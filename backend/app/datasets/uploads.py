"""Validate mapped flat order-line CSV and Excel files before publishing a dataset."""

import csv
import hashlib
import json
import re
from collections import Counter
from contextlib import contextmanager
from datetime import UTC, date, datetime
from decimal import Decimal, InvalidOperation
from io import BytesIO, StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal
from xml.etree.ElementTree import ParseError
from zipfile import BadZipFile, ZipFile

from defusedxml.common import DefusedXmlException
from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException
from pydantic import BaseModel, Field

from app.database import ROOT, engine
from app.datasets.load import DatasetRows, publish
from app.ingestion.profile import ORDERS, SourceError

MAX_BYTES = 20 * 1024 * 1024
MAX_ROWS = 100_000
MAX_COLUMNS = 64
MAX_CELL = 256
MAX_EXPANDED = 96 * 1024 * 1024

FIELDS = {
    "order_id": ("Order ID", True),
    "customer_id": ("Customer ID", True),
    "purchased_at": ("Order date", True),
    "status": ("Order status", True),
    "product_id": ("Product ID", True),
    "unit_price": ("Net unit price", True),
    "quantity": ("Quantity", False),
    "line_id": ("Line ID", False),
    "category": ("Category", False),
    "state": ("Customer state code", False),
    "seller": ("Seller ID", False),
    "freight": ("Line freight", False),
    "payment_method": ("Payment method", False),
    "payment_total": ("Order payment total", False),
    "cost": ("Unit cost", False),
    "discount": ("Unit discount", False),
    "refund": ("Line refund", False),
    "refunded_at": ("Refund date", False),
    "promised_at": ("Promised delivery date", False),
    "delivered_at": ("Actual delivery date", False),
    "review_score": ("Order review score", False),
    "marketing_channel": ("Marketing channel", False),
}


class UploadPlan(BaseModel):
    model_config = {"extra": "forbid"}
    name: str = Field(min_length=1, max_length=80)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    provenance: Literal["real", "synthetic", "unverified"] = "unverified"
    sheet: str | None = Field(None, max_length=31)
    mapping: dict[str, str] = Field(max_length=len(FIELDS))


@contextmanager
def sheet_rows(data: bytes, filename: str, sheet: str | None):
    suffix = Path(filename).suffix.lower()
    if not data or len(data) > MAX_BYTES:
        raise SourceError("Choose a nonempty file of up to 20 MiB.")
    if suffix == ".csv":
        try:
            content = data.decode("utf-8-sig")
            try:
                dialect = csv.Sniffer().sniff(content[:8192], delimiters=",;\t")
            except csv.Error:
                dialect = "excel"
            yield csv.reader(StringIO(content, newline=""), dialect, strict=True), [], None
        except (UnicodeError, csv.Error) as exc:
            raise SourceError("The file must be valid UTF-8 CSV.") from exc
        return
    if suffix != ".xlsx":
        raise SourceError("Choose a UTF-8 CSV or an Excel .xlsx file.")
    try:
        with ZipFile(BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > 1500 or sum(entry.file_size for entry in entries) > MAX_EXPANDED:
                raise SourceError("The expanded workbook exceeds the supported size.")
        workbook = load_workbook(BytesIO(data), read_only=True, data_only=False, keep_links=False)
        try:
            names = [worksheet.title for worksheet in workbook.worksheets]
            selected = sheet or (names[0] if names else None)
            if selected not in names:
                raise SourceError("Choose a valid worksheet in this workbook.")
            worksheet = workbook[selected]
            if worksheet.max_column and worksheet.max_column > MAX_COLUMNS:
                raise SourceError(f"The worksheet may contain up to {MAX_COLUMNS} columns.")
            worksheet.reset_dimensions()
            yield (
                worksheet.iter_rows(max_col=MAX_COLUMNS + 1, values_only=True),
                names,
                selected,
            )
        finally:
            workbook.close()
    except (
        BadZipFile,
        InvalidFileException,
        ValueError,
        KeyError,
        OSError,
        ParseError,
        DefusedXmlException,
    ) as exc:
        if isinstance(exc, SourceError):
            raise
        raise SourceError("The Excel workbook could not be read.") from exc


def trimmed(values) -> list:
    values = list(values)
    while values and values[-1] in (None, ""):
        values.pop()
    return values


def read_headers(rows) -> list[str]:
    headers = [str(value).strip() if value is not None else "" for value in trimmed(next(rows, []))]
    if not 0 < len(headers) <= MAX_COLUMNS or any(
        not name or len(name) > 100 or any(ord(char) < 32 for char in name) for name in headers
    ):
        raise SourceError("Use unique nonempty column names on the first row (up to 64 columns).")
    if len(headers) != len(set(headers)):
        raise SourceError("The file contains repeated column names.")
    return headers


def preview(data: bytes, filename: str, sheet: str | None) -> dict:
    with sheet_rows(data, filename, sheet) as (rows, sheets, selected):
        message = None
        try:
            headers = read_headers(rows)
        except SourceError as exc:
            if len(sheets) < 2:
                raise
            headers, message = [], str(exc)
        sample = []
        for index, values in enumerate(rows if headers else (), start=2):
            if index > MAX_ROWS + 1:
                raise SourceError(f"The file may contain up to {MAX_ROWS:,} data rows.")
            values = trimmed(values)
            if not values:
                continue
            if len(values) > len(headers):
                raise SourceError("A row contains more cells than the header.")
            sample.append(
                [
                    str(value)[:160] if value is not None else ""
                    for value in [*values, *([None] * (len(headers) - len(values)))]
                ]
            )
            if len(sample) >= 6:
                break
        if not sample and len(sheets) < 2:
            raise SourceError("The file has headers but no data rows.")
        if not sample and message is None:
            message = "This worksheet has no data rows. Choose another worksheet."
    return {
        "columns": headers,
        "rows": sample,
        "sheets": sheets,
        "sheet": selected,
        "message": message,
        "fields": [
            {"key": key, "label": label, "required": required}
            for key, (label, required) in FIELDS.items()
        ],
    }


def parsed_date(value, label: str) -> datetime | None:
    if value in (None, ""):
        return None
    if isinstance(value, date) and not isinstance(value, datetime):
        value = datetime.combine(value, datetime.min.time())
    try:
        stamp = value if isinstance(value, datetime) else datetime.fromisoformat(str(value))
        if not 1900 <= stamp.year <= 2100:
            raise ValueError
        return stamp.astimezone(UTC).replace(tzinfo=None) if stamp.tzinfo else stamp
    except (ValueError, OverflowError) as exc:
        raise SourceError(f"{label} must be an Excel date or ISO date/time (1900–2100).") from exc


def cell_text(value, label: str) -> str | None:
    if value is None:
        return None
    string = str(value).strip()
    if len(string) > MAX_CELL or any(ord(char) < 32 for char in string):
        raise SourceError(f"{label} exceeds 256 characters or contains control characters.")
    return string or None


def money(value, label: str) -> Decimal | None:
    if value in (None, ""):
        return None
    try:
        amount = Decimal(str(value).strip())
        if (
            not amount.is_finite()
            or not 0 <= amount < 10**10
            or amount != amount.quantize(Decimal("0.01"))
        ):
            raise ValueError
        return amount
    except (InvalidOperation, ValueError) as exc:
        raise SourceError(f"{label} must be nonnegative with at most two decimal places.") from exc


def integer(value, label: str, maximum: int, default: int | None) -> int | None:
    if value in (None, ""):
        return default
    amount = money(value, label)
    if amount is None or not 1 <= amount <= maximum or amount != int(amount):
        raise SourceError(f"{label} must be a whole number between 1 and {maximum}.")
    return int(amount)


def key(prefix: str, value: str) -> str:
    return hashlib.sha256(f"{prefix}:{value}".encode()).hexdigest()[:32]


def source_code(label: str, prefix: str) -> str:
    normalized = re.sub(r"[ -]+", "_", label.lower())
    if re.fullmatch(r"[a-z_]{1,30}", normalized):
        return normalized
    return prefix + "_" + "".join(chr(ord("a") + int(char, 16)) for char in key(prefix, label)[:12])


def mapped_line(mapped: dict, mapping: dict) -> dict:
    result = {}
    for field, (label, required) in FIELDS.items():
        value = mapped.get(field)
        if field.endswith("_at"):
            result[field] = parsed_date(value, label)
        elif field in {"unit_price", "freight", "payment_total", "cost", "discount", "refund"}:
            result[field] = money(value, label)
        elif field == "quantity":
            result[field] = integer(value, label, 10_000, 1 if field not in mapping else None)
            if result[field] is None:
                raise SourceError("Quantity is missing.")
        elif field == "review_score":
            result[field] = integer(value, label, 5, None)
        else:
            result[field] = cell_text(value, label)
        if required and result[field] is None:
            raise SourceError(f"{label} is required.")

    status = result["status"].lower().replace("cancelled", "canceled")
    if status not in ORDERS:
        raise SourceError("Use a supported order status such as delivered, shipped, or canceled.")
    result["status"] = status
    state = result["state"]
    if state and not re.fullmatch(r"[A-Za-z]{2}", state):
        raise SourceError("Customer state must contain two letters.")
    result["state"] = state.upper() if state else "--"
    if bool(result["payment_method"]) != (result["payment_total"] is not None):
        raise SourceError("Supply both payment method and total, or leave both blank.")
    if "line_id" in mapping and not result["line_id"]:
        raise SourceError("Line ID is required when its column is mapped.")

    purchased = result["purchased_at"]
    for field in ("promised_at", "delivered_at", "refunded_at"):
        if result[field] and result[field] < purchased:
            raise SourceError(f"{FIELDS[field][0]} precedes the order.")
    quantity = result["quantity"]
    for field in ("unit_price", "cost", "discount"):
        if result[field] is not None:
            result[field] *= quantity
            if result[field] >= 10**10:
                raise SourceError(f"{FIELDS[field][0]} × quantity exceeds the supported amount.")
    if result["refund"] and result["refund"] > result["unit_price"]:
        raise SourceError("The line refund exceeds the net line amount.")
    return result


class FlatDataset:
    def __init__(self, rows: DatasetRows):
        self.rows = rows
        self.order_headers = {}
        self.line_counts = Counter()
        self.line_ids = set()
        self.customers = set()
        self.products = {}
        self.categories = set()
        self.sellers = set()
        self.statuses = Counter()
        self.first = None
        self.last = None

    def add(self, row: dict):
        order_id = key("order", row["order_id"])
        customer = key("customer", row["customer_id"])
        # A stable person can ship to different states; those observations have separate address keys.
        address = key("address", customer + ":" + row["state"])
        product = key("product", row["product_id"])
        seller = key("seller", row["seller"] or "unreported")
        category = key("category", row["category"]) if row["category"] else None
        header = (
            address,
            row["status"],
            row["purchased_at"],
            row["delivered_at"],
            row["promised_at"],
            row["marketing_channel"],
            row["payment_method"],
            row["payment_total"],
            row["review_score"],
        )
        if order_id in self.order_headers and self.order_headers[order_id] != header:
            raise SourceError("Repeated order IDs must have identical order-level fields.")
        if row["line_id"] and (order_id, row["line_id"]) in self.line_ids:
            raise SourceError("Line ID is repeated within this order.")
        if product in self.products and self.products[product] != category:
            raise SourceError("The same product ID has conflicting categories.")
        if row["line_id"]:
            self.line_ids.add((order_id, row["line_id"]))

        if address not in self.customers:
            self.customers.add(address)
            self.rows.add("customers", (address, customer, "00000", "Unreported", row["state"]))
        if seller not in self.sellers:
            self.sellers.add(seller)
            self.rows.add("sellers", (seller, "00000", row["seller"] or "Unreported", "--"))
        if category and category not in self.categories:
            self.categories.add(category)
            self.rows.add("categories", (category, row["category"]))
        if product not in self.products:
            self.products[product] = category
            self.rows.add("products", (product, category, None, None, None, None, None, None, None))

        if order_id not in self.order_headers:
            self.order_headers[order_id] = header
            self.rows.add(
                "orders",
                (
                    order_id,
                    address,
                    row["status"],
                    row["purchased_at"],
                    None,
                    None,
                    row["delivered_at"],
                    row["promised_at"],
                    row["marketing_channel"],
                ),
            )
            self.statuses[row["status"]] += 1
            day = row["purchased_at"].date()
            self.first = day if self.first is None else min(self.first, day)
            self.last = day if self.last is None else max(self.last, day)
            if row["payment_method"]:
                self.rows.add(
                    "order_payments",
                    (
                        order_id,
                        1,
                        source_code(row["payment_method"], "method"),
                        0,
                        row["payment_total"],
                    ),
                )
            if row["review_score"]:
                self.rows.add(
                    "order_reviews",
                    (
                        key("review", order_id),
                        order_id,
                        row["review_score"],
                        None,
                        None,
                        None,
                        None,
                    ),
                )
        self.line_counts[order_id] += 1
        line = self.line_counts[order_id]
        self.rows.add(
            "order_items",
            (
                order_id,
                line,
                product,
                seller,
                None,
                row["unit_price"],
                row["freight"] or 0,
                row["quantity"],
                row["cost"],
                row["discount"],
            ),
        )
        if row["refund"]:
            self.rows.add(
                "order_refunds", (order_id, line, row["refunded_at"], row["refund"], None)
            )


def mapping_positions(headers: list[str], mapping: dict) -> dict:
    missing = [
        label for key, (label, required) in FIELDS.items() if required and key not in mapping
    ]
    if missing:
        raise SourceError("Map these required fields: " + ", ".join(missing) + ".")
    if set(mapping) - set(FIELDS) or any(column not in headers for column in mapping.values()):
        raise SourceError("The mapping contains an invalid field or source column.")
    if len(set(mapping.values())) != len(mapping):
        raise SourceError("Map each source column to at most one field.")
    if ("payment_method" in mapping) != ("payment_total" in mapping):
        raise SourceError("Map both payment columns or leave both unmapped.")
    return {field: headers.index(column) for field, column in mapping.items()}


def process_upload(
    data: bytes, filename: str, plan: UploadPlan, *, commit=False, database=engine, owner_id=None
) -> dict:
    if not cell_text(plan.name, "Dataset name"):
        raise SourceError("Enter a dataset name.")
    workspace = ROOT / ".runtime"
    workspace.mkdir(exist_ok=True)
    tables = [
        "categories",
        "customers",
        "sellers",
        "products",
        "orders",
        "order_items",
        "order_payments",
        "order_reviews",
        "order_refunds",
    ]
    with TemporaryDirectory(prefix="upload-", dir=workspace) as directory:
        with (
            DatasetRows(Path(directory), tables) as writer,
            sheet_rows(data, filename, plan.sheet) as source,
        ):
            rows, _sheets, sheet = source
            headers = read_headers(rows)
            positions = mapping_positions(headers, plan.mapping)
            dataset = FlatDataset(writer)
            source_count, error_count, errors = 0, 0, []
            for line, values in enumerate(rows, start=2):
                if line > MAX_ROWS + 1:
                    raise SourceError(f"The file may contain up to {MAX_ROWS:,} data rows.")
                values = trimmed(values)
                if not values:
                    continue
                source_count += 1
                try:
                    if len(values) > len(headers):
                        raise SourceError("The row contains more cells than the header.")
                    mapped = {
                        field: values[index] if index < len(values) else None
                        for field, index in positions.items()
                    }
                    dataset.add(mapped_line(mapped, plan.mapping))
                except SourceError as exc:
                    error_count += 1
                    if len(errors) < 20:
                        errors.append({"row": line, "message": str(exc)})
        if not source_count:
            raise SourceError("The file has headers but no data rows.")
        coverage = (
            {"start": dataset.first.isoformat(), "end": dataset.last.isoformat()}
            if dataset.first
            else None
        )
        report = {
            "valid": error_count == 0,
            "error_count": error_count,
            "errors": errors,
            "source_rows": source_count,
            "order_count": len(dataset.order_headers),
            "coverage": coverage,
        }
        if not commit or error_count:
            return report
        checksum = hashlib.sha256(data).hexdigest()
        metadata = {
            "filename": filename,
            "worksheet": sheet,
            "file_sha256": checksum,
            "source_rows": source_count,
            "mapping": plan.mapping,
        }
        import_id = (
            "custom-"
            + hashlib.sha256(
                (
                    checksum + str(owner_id or "") + json.dumps(plan.model_dump(), sort_keys=True)
                ).encode()
            ).hexdigest()[:24]
        )
        entry = {
            "id": import_id,
            "name": plan.name.strip(),
            "kind": "custom",
            "provenance": plan.provenance,
            "currency": plan.currency,
            "source": filename,
            "metadata": metadata,
            "capabilities": {
                flag: column in plan.mapping
                for flag, column in {
                    "categories": "category",
                    "location": "state",
                    "sellers": "seller",
                    "payments": "payment_method",
                    "delivery": "delivered_at",
                    "reviews": "review_score",
                    "costs": "cost",
                    "discounts": "discount",
                    "refunds": "refund",
                    "marketing": "marketing_channel",
                }.items()
            },
        }
        profile = writer.profile(coverage, dataset.statuses, {"uploaded_source_rows": source_count})
        publish(
            writer,
            profile,
            entry=entry,
            database=database,
            owner_id=owner_id,
            progress=lambda _: None,
        )
        return report | {"dataset_id": import_id}
