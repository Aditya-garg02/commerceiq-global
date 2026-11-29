import csv
from decimal import Decimal

import pytest

from app.ingestion.profile import SourceError, parse_value, profile, read_rows
from app.ingestion.spec import SOURCES, Column


def test_money_validation():
    price = Column("price", Decimal)
    assert parse_value(price, "12.50") == Decimal("12.50")
    for invalid in ("NaN", "Infinity", "-1", "12.001", "10000000000"):
        with pytest.raises(ValueError):
            parse_value(price, invalid)


def test_missing_files_are_reported_together(tmp_path):
    with pytest.raises(SourceError, match=r"Missing Olist files: .*customers.*geolocation"):
        profile(tmp_path)


def test_reviews_allow_multiline_source_text_and_missing_title(tmp_path):
    source = next(source for source in SOURCES if source.table == "order_reviews")
    path = tmp_path / source.filename
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow([column.name for column in source.columns])
        writer.writerow(
            [
                "a" * 32,
                "b" * 32,
                5,
                "",
                "Ótimo!\nMuito obrigado.",
                "2018-01-01 00:00:00",
                "2018-01-02 10:00:00",
            ]
        )
    (row,) = list(read_rows(path, source))
    assert row[3:5] == (None, "Ótimo!\nMuito obrigado.")


def test_rejects_duplicate_header(tmp_path):
    source = SOURCES[0]
    path = tmp_path / source.filename
    path.write_text("product_category_name,product_category_name\nfoo,bar\n", encoding="utf-8")
    with pytest.raises(SourceError, match="expected columns"):
        list(read_rows(path, source))
