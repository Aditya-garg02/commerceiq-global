"""Profile and validate the local Olist source files without writing to them."""

import csv
import hashlib
import json
from collections import Counter
from datetime import datetime
from decimal import Decimal, InvalidOperation
from math import isfinite
from pathlib import Path

from app.ingestion.spec import SOURCES, Column, Source

ROOT = Path(__file__).resolve().parents[3]
DEFAULT_SOURCE = ROOT / "data" / "raw" / "olist"
MAX_SOURCE_SIZE = 256 * 1024 * 1024
ORDERS = {
    "approved",
    "canceled",
    "created",
    "delivered",
    "invoiced",
    "processing",
    "shipped",
    "unavailable",
}


class SourceError(ValueError):
    """Invalid or incomplete Olist source data."""


def parse_value(column: Column, value: str):
    if value == "":
        if column.nullable:
            return None
        raise ValueError("required value is empty")
    if column.kind is datetime:
        return datetime.strptime(value, "%Y-%m-%d %H:%M:%S")
    if "\x00" in value:
        raise ValueError("contains a NUL character")
    parsed = column.kind(value)
    if column.kind is Decimal and (
        not parsed.is_finite() or parsed < 0 or parsed >= 10**10 or parsed.as_tuple().exponent < -2
    ):
        raise ValueError("expected a nonnegative BRL amount with at most two decimal places")
    if column.kind is int and not 0 <= parsed <= 2**31 - 1:
        raise ValueError("integer is out of range")
    if column.name in {"order_item_id", "payment_sequential"} and parsed == 0:
        raise ValueError("expected a positive sequence number")
    if column.kind is float and not isfinite(parsed):
        raise ValueError("expected a finite coordinate")
    if column.name == "order_status" and parsed not in ORDERS:
        raise ValueError("unknown order status")
    if (
        column.name.endswith("_id")
        and column.kind is str
        and (len(parsed) != 32 or any(char not in "0123456789abcdef" for char in parsed))
    ):
        raise ValueError("expected a 32-character Olist identifier")
    if column.name.endswith("_zip_code_prefix") and (
        not parsed.isascii() or not parsed.isdigit() or not 1 <= len(parsed) <= 5
    ):
        raise ValueError("expected a one- to five-digit ZIP prefix")
    if column.name == "review_score" and not 1 <= parsed <= 5:
        raise ValueError("expected a score from one to five")
    if column.name.endswith("_state") and (
        len(parsed) != 2 or not parsed.isascii() or not parsed.isalpha() or not parsed.isupper()
    ):
        raise ValueError("expected a two-letter Brazilian state code")
    return parsed


def read_rows(path: Path, source: Source):
    if not path.is_file() or path.stat().st_size > MAX_SOURCE_SIZE:
        raise SourceError(f"{source.filename}: missing or larger than 256 MiB")
    try:
        with path.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.reader(stream, strict=True)
            expected = [column.source or column.name for column in source.columns]
            header = next(reader, [])
            if sorted(header) != sorted(expected):
                raise SourceError(f"{source.filename}: expected columns {expected}, got {header}")
            positions = [header.index(name) for name in expected]
            for row in reader:
                if len(row) != len(expected):
                    raise SourceError(f"{source.filename}, line {reader.line_num}: invalid width")
                converted = []
                for column, position in zip(source.columns, positions, strict=True):
                    try:
                        converted.append(parse_value(column, row[position]))
                    except (ValueError, InvalidOperation) as exc:
                        raise SourceError(
                            f"{source.filename}, line {reader.line_num}, {column.name}: {exc}"
                        ) from exc
                yield tuple(converted)
    except (UnicodeError, csv.Error) as exc:
        raise SourceError(f"{source.filename}: invalid UTF-8 or CSV structure") from exc


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def profile(root: Path) -> dict:
    absent = [source.filename for source in SOURCES if not (root / source.filename).is_file()]
    if absent:
        raise SourceError("Missing Olist files: " + ", ".join(absent))
    result = {"files": {}, "quality_notes": {}, "coverage": {}, "order_statuses": {}}
    keys = {}
    values = {}
    for source in SOURCES:
        path = root / source.filename
        if path.stat().st_size > MAX_SOURCE_SIZE:
            raise SourceError(f"{source.filename}: larger than 256 MiB")
        checksum = digest(path)
        columns = {column.name: i for i, column in enumerate(source.columns)}
        missing = [0] * len(columns)
        primary = set()
        observed = set()
        duplicate_rows = 0
        count = 0
        tracked_names = {
            "customers": ("customer_unique_id", "customer_zip_code_prefix"),
            "sellers": ("seller_zip_code_prefix",),
            "products": ("product_category_name",),
            "geolocation": ("geolocation_zip_code_prefix",),
            "order_reviews": ("review_id", "order_id"),
        }.get(source.table, ())
        tracked = {name: set() for name in tracked_names}
        time_min, time_max = datetime.max, datetime.min
        statuses = Counter()
        quality = Counter()
        for row in read_rows(path, source):
            count += 1
            for index, value in enumerate(row):
                missing[index] += value is None
            if source.key:
                key = tuple(row[columns[name]] for name in source.key)
                if key in primary:
                    raise SourceError(f"{source.filename}, record {count}: duplicate primary key")
                primary.add(key)
            else:
                if row in observed:
                    duplicate_rows += 1
                observed.add(row)
            for local, target, remote in source.references:
                if (row[columns[local]],) not in keys[(target, remote)]:
                    raise SourceError(f"{source.filename}, record {count}: unmatched {local}")
            for name, distinct in tracked.items():
                distinct.add(row[columns[name]])
            if source.table == "orders":
                purchased = row[3]
                time_min, time_max = min(time_min, purchased), max(time_max, purchased)
                statuses[row[2]] += 1
                if row[2] == "delivered" and row[6] is None:
                    quality["delivered_order_missing_delivery_timestamp"] += 1
                if row[6] is not None and row[6] < purchased:
                    quality["delivery_timestamp_before_purchase"] += 1
            if source.table == "geolocation" and (
                not -90 <= row[1] <= 90 or not -180 <= row[2] <= 180
            ):
                quality["out_of_range_geolocation_coordinates"] += 1
        if not count:
            raise SourceError(f"{source.filename}: contains no data records")
        if digest(path) != checksum:
            raise SourceError(f"{source.filename}: source changed while profiling")
        if len(source.key) == 1:
            keys[(source.table, source.key[0])] = primary
        for name, distinct in tracked.items():
            values[name] = distinct
        if source.table == "orders":
            result["coverage"] = {
                "start": time_min.date().isoformat(),
                "end": time_max.date().isoformat(),
            }
            result["order_statuses"] = dict(statuses)
        result["quality_notes"].update(quality)
        result["files"][source.table] = {
            "filename": source.filename,
            "rows": count,
            "sha256": checksum,
            "duplicate_rows": duplicate_rows,
            "key": source.key,
            "relationships": [
                {"column": name, "table": table, "target": remote, "orphans": 0}
                for name, table, remote in source.references
            ],
            "columns": [
                {
                    "name": column.name,
                    "source": column.source or column.name,
                    "type": column.kind.__name__,
                    "nullable": column.nullable,
                    "missing": missing[i],
                }
                for i, column in enumerate(source.columns)
            ],
        }
    known_categories = {key[0] for key in keys[("categories", "product_category_name")]}
    result["quality_notes"].update(
        {
            "distinct_customers": len(values["customer_unique_id"]),
            "categories_without_translation": len(
                values["product_category_name"] - known_categories - {None}
            ),
            "customer_zip_prefixes_without_geolocation": len(
                values["customer_zip_code_prefix"] - values["geolocation_zip_code_prefix"]
            ),
            "seller_zip_prefixes_without_geolocation": len(
                values["seller_zip_code_prefix"] - values["geolocation_zip_code_prefix"]
            ),
            "reused_review_ids": result["files"]["order_reviews"]["rows"]
            - len(values["review_id"]),
            "additional_reviews_per_order": (
                result["files"]["order_reviews"]["rows"] - len(values["order_id"])
            ),
        }
    )
    return result


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    try:
        output = json.dumps(profile(args.source), indent=2, ensure_ascii=False)
    except SourceError as exc:
        parser.exit(1, f"{exc}\n")
    if args.output:
        args.output.write_text(output + "\n", encoding="utf-8")
    else:
        print(output)
