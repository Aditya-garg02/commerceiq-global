"""Global market observations and native international sales. Sources never share a query."""

from datetime import date
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import text
from sqlalchemy.engine import Connection

from app.access import SessionUser
from app.database import read_snapshot
from app.datasets.global_sources import BY_ALPHA2, COUNTRIES, require_global
from app.reporting.builder import Report
from app.reporting.formats import EXPORTERS, MIME, filename

router = APIRouter(prefix="/api", tags=["global intelligence"])
Database = Annotated[Connection, Depends(read_snapshot)]
MARKET_SLICES = {
    "C00001": ("total_sales", "turnover_share"),
    "C00002": ("domestic_sales", "domestic_share"),
    "C00003": ("international_sales", "international_share"),
}
MARKET_LABELS = {
    "total_sales": "Total e-commerce sales",
    "domestic_sales": "Domestic e-commerce sales",
    "international_sales": "International e-commerce sales",
    "turnover_share": "E-commerce share of turnover",
    "domestic_share": "Domestic share of turnover",
    "international_share": "International share of turnover",
}
MARKETS = text("""
    SELECT year, economy, economy_name, market, usd_millions, turnover_pct, usd_note, turnover_note
    FROM market_observations
    WHERE series = 'total' AND enterprise_size = '00' AND sale = 'TOTURN' AND activity = 'TOT'
      AND market IN ('C00001', 'C00002', 'C00003')
      AND (usd_millions IS NOT NULL OR turnover_pct IS NOT NULL)
    ORDER BY year, economy, market
""")
INTERNATIONAL = text(Path(__file__).with_name("international.sql").read_text(encoding="utf-8"))


def market_series(connection):
    entry = require_global(connection, "unctad")
    economies, points = {}, []
    for row in connection.execute(MARKETS).mappings():
        code = row["economy"]
        if code not in COUNTRIES:
            continue
        economies[code] = {"code": code, **COUNTRIES[code], "name": row["economy_name"]}
        for metric, value_key, note_key in zip(
            MARKET_SLICES[row["market"]],
            ("usd_millions", "turnover_pct"),
            ("usd_note", "turnover_note"),
            strict=True,
        ):
            if row[value_key] is not None:
                points.append(
                    {
                        "code": code,
                        "year": row["year"],
                        "metric": metric,
                        "value": row[value_key],
                        "note": row[note_key],
                    }
                )
    return {
        "source": entry,
        "economies": sorted(economies.values(), key=lambda item: item["name"]),
        "observations": points,
    }


@router.get("/markets")
def markets(connection: Database, _user: SessionUser):
    return market_series(connection)


def market_report(connection, metric, year, countries):
    if metric not in MARKET_LABELS:
        raise HTTPException(422, "Select a supported market measure.")
    report_data = market_series(connection)
    names = {row["code"]: row["name"] for row in report_data["economies"]}
    codes = countries.split(",")
    if not set(codes) <= names.keys() or len(codes) != len(set(codes)):
        raise HTTPException(422, "Select up to five distinct reporting economies.")
    points = sorted(
        (
            row
            for row in report_data["observations"]
            if row["metric"] == metric and row["code"] in codes
        ),
        key=lambda row: (row["year"], names[row["code"]]),
    )
    if not points:
        raise HTTPException(422, "Choose economies with observations for this measure.")
    current = [row for row in points if row["year"] == year]
    unit = "% of turnover" if metric.endswith("share") else "USD millions"
    source = report_data["source"]
    scope = {key: source[key] for key in ("id", "name", "source", "provenance")}
    scope |= {
        "currency": unit,
        "period": {"start": f"{points[0]['year']}-01-01", "end": f"{points[-1]['year']}-12-31"},
        "filters": {
            "measure": MARKET_LABELS[metric],
            "reporting year": year,
            "economies": ", ".join(names[code] for code in codes),
        },
    }
    return Report(
        "Market comparison",
        scope,
        ["Economy", "Year", unit, "Source note"],
        [[names[row["code"]], row["year"], row["value"], row["note"]] for row in points],
        [
            f"The reporting year {year} has {len(current)} observed values among {len(codes)} selected economies."
        ],
        [],
        [
            "The comparison uses the published all-enterprise, all-available-activity series. Missing observations are omitted. Monetary values use current U.S. dollars."
        ],
        {
            "type": "bar",
            "label": MARKET_LABELS[metric] + f" ({unit})",
            "points": [
                {"label": names[row["code"]], "value": float(row["value"])} for row in current
            ],
        }
        if current
        else None,
    )


@router.get("/markets/export/{format}")
def export_markets(
    connection: Database,
    _user: SessionUser,
    format: Literal["pdf", "xlsx"],
    metric: str,
    year: Annotated[int, Query(ge=1900, le=2200)],
    countries: Annotated[str, Query(pattern=r"^\d{3}(,\d{3}){0,4}$")],
):
    report = market_report(connection, metric, year, countries)
    return Response(
        EXPORTERS[format](report),
        media_type=MIME[format],
        headers={
            "Content-Disposition": f'attachment; filename="{filename(report, format)}"',
        },
    )


def international_sales(connection, start=None, end=None, country=None, bucket="month"):
    entry = require_global(connection, "analytics-engineering")
    coverage = entry["coverage"]
    earliest, latest = date.fromisoformat(coverage["start"]), date.fromisoformat(coverage["end"])
    start, end = start or earliest, end or latest
    if not earliest <= start <= end <= latest:
        raise HTTPException(422, f"Select dates between {earliest} and {latest}.")
    if country and country not in entry["metadata"]["countries"]:
        raise HTTPException(422, "Select a country represented in this dataset.")
    data = (
        connection.execute(
            INTERNATIONAL, {"start": start, "end": end, "country": country, "bucket": bucket}
        )
        .mappings()
        .one()
    )
    countries = []
    for row in data["countries"]:
        geo = BY_ALPHA2.get(row["country"], {})
        countries.append(
            row
            | {
                "name": geo.get("name", row["country"]),
                "code": next(
                    (code for code, item in COUNTRIES.items() if item["iso2"] == row["country"]),
                    None,
                ),
            }
        )
    return dict(data) | {
        "source": entry,
        "period": {"start": start, "end": end},
        "countries": countries,
    }


@router.get("/international")
def international(
    connection: Database,
    _user: SessionUser,
    start: date | None = None,
    end: date | None = None,
    country: Annotated[str | None, Query(pattern="^[A-Z]{2}$")] = None,
    bucket: Literal["day", "week", "month", "quarter", "year"] = "month",
):
    return international_sales(connection, start, end, country, bucket)
