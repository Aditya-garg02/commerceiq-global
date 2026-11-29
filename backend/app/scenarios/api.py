"""Authenticated reference, calculation, personal library, and report endpoints."""

import json
from contextlib import contextmanager
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.engine import Connection

from app.access import SessionUser, require_user
from app.database import read_snapshot, write_workspace
from app.datasets.registry import (
    DATASET_PATTERN,
    DEFAULT_DATASET,
    DatasetParameter,
    authorized_dataset,
)
from app.reporting.builder import Report
from app.reporting.formats import MIME, csv_report, filename, pdf_report
from app.scenarios.baseline import load_baseline
from app.scenarios.model import Assumptions, Reference, calculate

router = APIRouter(prefix="/api/scenarios", tags=["business scenarios"])
Read = Annotated[Connection, Depends(read_snapshot)]
read = contextmanager(read_snapshot)
write = contextmanager(write_workspace)
Category = Annotated[str, Field(min_length=1, max_length=300)]
FileFormat = Literal["csv", "pdf"]

METRICS = {
    "units": "Units sold",
    "gross": "Gross revenue",
    "discounts": "Discounts",
    "refunds": "Refunds",
    "net": "Net revenue",
    "product_cost": "Product cost",
    "shipping": "Shipping cost",
    "gross_profit": "Gross profit",
    "gross_margin": "Gross margin (%)",
    "contribution": "Contribution margin",
    "contribution_unit": "Contribution per unit",
    "fixed": "Fixed overhead",
    "marketing": "Marketing spend",
    "operating_profit": "Operating profit",
    "break_even": "Break-even units",
}


class Preview(BaseModel):
    model_config = {"extra": "forbid"}
    reference: Reference
    assumptions: Assumptions


class Scenario(BaseModel):
    model_config = {"extra": "forbid", "str_strip_whitespace": True}
    name: str = Field(min_length=1, max_length=100, pattern=r"^[^\x00-\x1f\x7f]+$")
    dataset: str = Field(DEFAULT_DATASET, pattern=DATASET_PATTERN)
    start: date | None = None
    end: date | None = None
    category: Category | None = None
    assumptions: Assumptions


@router.get("/baseline")
def baseline(
    connection: Read,
    user: SessionUser,
    dataset: DatasetParameter = DEFAULT_DATASET,
    start: date | None = None,
    end: date | None = None,
    category: Annotated[str | None, Query(min_length=1, max_length=300)] = None,
):
    return load_baseline(connection, user, dataset, start, end, category)


@router.post("/calculate")
def evaluate(payload: Preview, _user: SessionUser):
    return calculate(payload.reference, payload.assumptions)


def capture(connection, user, payload):
    reference = load_baseline(
        connection, user, payload.dataset, payload.start, payload.end, payload.category
    )
    reference.pop("categories")
    return {
        "baseline": reference,
        "assumptions": payload.assumptions,
        "result": calculate(reference["reference"], payload.assumptions),
    }


@router.get("")
def library(connection: Read, user: SessionUser, dataset: DatasetParameter = DEFAULT_DATASET):
    if dataset != "analytics-engineering":
        if dataset == "unctad":
            return []
        authorized_dataset(connection, dataset, user)
    return list(
        connection.execute(
            text("""
        SELECT id, name, created_at, snapshot->'baseline'->'period' AS period,
               snapshot->'baseline'->>'category' AS category
        FROM business_scenarios WHERE owner_id = :owner AND dataset_id = :dataset
        ORDER BY created_at DESC, id DESC LIMIT 100
    """),
            {"owner": user.id, "dataset": dataset},
        ).mappings()
    )


@router.post("", status_code=201)
def save(payload: Scenario, request: Request):
    with read() as connection:
        user = require_user(request, connection)
        snapshot = capture(connection, user, payload)
    identifier = uuid4()
    with write() as connection:
        connection.execute(
            text("""
            INSERT INTO business_scenarios (id, owner_id, dataset_id, name, snapshot)
            VALUES (:id, :owner, :dataset, :name, CAST(:snapshot AS jsonb))
        """),
            {
                "id": identifier,
                "owner": user.id,
                "dataset": payload.dataset,
                "name": payload.name,
                "snapshot": json.dumps(jsonable_encoder(snapshot)),
            },
        )
    return {"id": identifier, "name": payload.name, "snapshot": snapshot}


def lookup(connection, user, identifier):
    row = (
        connection.execute(
            text("""
        SELECT id, dataset_id, name, snapshot, created_at
        FROM business_scenarios WHERE id = :id AND owner_id = :owner
    """),
            {"id": identifier, "owner": user.id},
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise HTTPException(404, "Saved scenario not found.")
    if row["dataset_id"] != "analytics-engineering":
        authorized_dataset(connection, row["dataset_id"], user)
    return dict(row)


@router.get("/{identifier}")
def saved(connection: Read, user: SessionUser, identifier: UUID):
    return lookup(connection, user, identifier)


@router.delete("/{identifier}", status_code=204)
def delete(request: Request, identifier: UUID):
    with write() as connection:
        user = require_user(request, connection)
        removed = connection.execute(
            text("""
            DELETE FROM business_scenarios WHERE owner_id = :owner AND id = :id RETURNING id
        """),
            {"owner": user.id, "id": identifier},
        ).scalar_one_or_none()
    if removed is None:
        raise HTTPException(404, "Saved scenario not found.")
    return Response(status_code=204)


ASSUMPTION_LABELS = {
    "price": "List price per unit",
    "discount": "Discount (%)",
    "demand": "Demand before shifts (units)",
    "cost": "Product cost per unit",
    "shipping": "Shipping cost per unit",
    "refund": "Refunds (% of sales)",
    "marketing": "Marketing spend",
    "fixed": "Fixed overhead",
    "acquisition": "New-customer demand shift (%)",
    "retention": "Repeat-customer demand shift (%)",
    "demand_band": "Demand range (±%)",
}


def report(name, snapshot, extension):
    reference = snapshot["baseline"]
    result = snapshot["result"]
    cases = [
        result["baseline"],
        *(result["cases"][case] for case in ("downside", "expected", "upside")),
    ]
    rows = [["Modeled " + label, *(case[key] for case in cases)] for key, label in METRICS.items()]
    rows += [
        ["Expected net revenue change", None, None, result["revenue_change"]["amount"], None],
        ["Expected operating profit change", None, None, result["profit_change"]["amount"], None],
        ["Estimated marketing ROI (%)", None, None, result["marketing_roi"], None],
    ]
    rows += [
        ["Recorded merchandise sales", reference["observed"]["sales"], None, None, None],
        ["Recorded units", reference["reference"]["units"], None, None, None],
    ]
    for key, label in ASSUMPTION_LABELS.items():
        value = snapshot["assumptions"][key]
        rows.append(
            [
                "Input · " + label,
                None,
                None,
                "Use reference" if value is None else Decimal(str(value)),
                None,
            ]
        )
    rows.extend(
        [
            f"Sensitivity · price {float(row['price_change']):+g}% / {units} units",
            None,
            None,
            profit,
            None,
        ]
        for row in result["sensitivity"]
        for units, profit in zip(result["demand_steps"], row["cells"], strict=True)
    )
    scope = reference["source"] | {
        "period": reference["period"],
        "filters": {"Category": reference["category"] or "All categories"},
    }
    document = Report(
        "What-if simulation · " + name,
        scope,
        ["Modeled metric or input", "Reference", "Downside", "Expected", "Upside"],
        rows,
        ["All outputs are scenario estimates. The imported source provides reference inputs."],
        [],
        reference["notes"],
        None,
    )
    content = csv_report(document) if extension == "csv" else pdf_report(document)
    return Response(
        content,
        media_type=MIME[extension],
        headers={"Content-Disposition": f'attachment; filename="{filename(document, extension)}"'},
    )


@router.post("/export/{extension}")
def export_draft(extension: FileFormat, payload: Scenario, connection: Read, user: SessionUser):
    return report(payload.name, jsonable_encoder(capture(connection, user, payload)), extension)


@router.get("/{identifier}/export/{extension}")
def export_saved(extension: FileFormat, identifier: UUID, connection: Read, user: SessionUser):
    entry = lookup(connection, user, identifier)
    return report(entry["name"], entry["snapshot"], extension)
