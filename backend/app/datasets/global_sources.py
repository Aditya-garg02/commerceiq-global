"""Metadata and read-only access for the separate global source schemas."""

import json
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import text

COUNTRIES = json.loads(Path(__file__).with_name("geographies.json").read_text(encoding="utf-8"))
BY_ALPHA2 = {row["iso2"]: row for row in COUNTRIES.values()}
GLOBAL_SOURCES = {
    "unctad": {
        "name": "UNCTAD Market Intelligence",
        "kind": "market",
        "provenance": "official",
        "source": "UN Trade and Development (UNCTADstat) · Annual e-commerce sales",
        "capabilities": {"market": True, "countries": True},
    },
    "analytics-engineering": {
        "name": "Analytics Engineering",
        "kind": "international",
        "provenance": "synthetic",
        "source": "Analytics Engineering · Ecommerce Sales & Returns Dataset v1.0.1 (CC BY 4.0)",
        "capabilities": {
            "countries": True,
            "categories": True,
            "payments": True,
            "costs": True,
            "refunds": True,
            "discounts": True,
            "marketing": True,
        },
    },
}


def global_source(connection, source_id, *, snapshot=False):
    metadata = GLOBAL_SOURCES[source_id]
    stored = (
        connection.execute(
            text("""
        SELECT fingerprint, imported_at, profile FROM global_source_imports WHERE source_id = :id
    """),
            {"id": source_id},
        )
        .mappings()
        .one_or_none()
    )
    profile = stored["profile"] if stored else {}
    market = source_id == "unctad"
    files = profile.get("files", {})
    result = {
        "id": source_id,
        "currency": "USD",
        **metadata,
        "coverage": profile.get("coverage"),
        "imported_at": stored["imported_at"] if stored else None,
        "record_count": sum(f["rows"] for f in files.values())
        if market and files
        else files.get("orders", {}).get("rows"),
        "ready": stored is not None,
        "metadata": {"annual": market, "countries": profile.get("countries", [])},
    }
    return result | {"snapshot": dict(stored) if stored else None} if snapshot else result


def require_global(connection, source_id):
    entry = global_source(connection, source_id)
    if not entry["ready"]:
        raise HTTPException(404, "Import the local source before running this analysis.")
    return entry
