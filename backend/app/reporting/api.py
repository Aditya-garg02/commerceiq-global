"""Personal report configuration and authenticated export history."""

from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import text

from app.access import Read, SessionUser, Write
from app.datasets.registry import authorized_dataset
from app.reporting.builder import REPORTS, ReportConfig, build, validate_scope
from app.reporting.formats import EXPORTERS, MIME, filename

router = APIRouter(prefix="/api/reports", tags=["reporting"])
ExportFormat = Literal["pdf", "xlsx", "csv", "png"]


@router.get("/options")
def options(_user: SessionUser):
    return [
        {"type": key, "label": label, "columns": columns}
        for key, (label, columns) in REPORTS.items()
    ]


@router.post("/preview")
def preview(configuration: ReportConfig, user: SessionUser, connection: Read):
    return build(connection, configuration, user).preview()


@router.get("")
def library(user: SessionUser, connection: Read):
    scope = {"owner": user.id}
    saved = connection.execute(
        text("""
        SELECT id, dataset_id, title, configuration, created_at
        FROM saved_reports WHERE owner_id = :owner ORDER BY created_at DESC, id LIMIT 50
    """),
        scope,
    ).mappings()
    runs = connection.execute(
        text("""
        SELECT id, dataset_id, title, format, filename, created_at
        FROM report_runs WHERE owner_id = :owner ORDER BY created_at DESC, id LIMIT 50
    """),
        scope,
    ).mappings()
    return {"saved": [dict(row) for row in saved], "history": [dict(row) for row in runs]}


@router.post("/saved", status_code=201)
def save(configuration: ReportConfig, user: SessionUser, connection: Write):
    entry, _period, _columns = validate_scope(connection, configuration, user)
    identifier = uuid4()
    connection.execute(
        text("""
        INSERT INTO saved_reports (id, owner_id, dataset_id, title, configuration)
        VALUES (:id, :owner, :dataset, :title, CAST(:configuration AS jsonb))
    """),
        {
            "id": identifier,
            "owner": user.id,
            "dataset": entry.id,
            "title": configuration.title,
            "configuration": configuration.model_dump_json(),
        },
    )
    return {"id": identifier}


@router.post("/export/{format}", status_code=201)
def export(format: ExportFormat, config: ReportConfig, user: SessionUser, connection: Write):
    if user.role == "guest":
        connection.execute(
            text("SELECT pg_advisory_xact_lock(hashtext(:owner), 67)"), {"owner": str(user.id)}
        )
        saved = connection.scalar(
            text("SELECT count(*) FROM report_runs WHERE owner_id = :owner"), {"owner": user.id}
        )
        if saved >= 4:
            raise HTTPException(429, "This demo session has reached its four-report export limit.")
    report = build(connection, config, user)
    artifact = EXPORTERS[format](report)
    size_limit = 2 if user.role == "guest" else 12
    if len(artifact) > size_limit * 1024 * 1024:
        raise HTTPException(422, f"The artifact exceeds {size_limit} MiB. Narrow the report scope.")
    identifier, name = uuid4(), filename(report, format)
    connection.execute(
        text("""
        INSERT INTO report_runs (id, owner_id, dataset_id, title, format, filename, artifact)
        VALUES (:id, :owner, :dataset, :title, :format, :filename, :artifact)
    """),
        {
            "id": identifier,
            "owner": user.id,
            "dataset": report.scope["id"],
            "title": report.title,
            "format": format,
            "filename": name,
            "artifact": artifact,
        },
    )
    return {"id": identifier, "filename": name}


@router.get("/history/{identifier}/file")
def download(identifier: UUID, user: SessionUser, connection: Read):
    row = (
        connection.execute(
            text("""
        SELECT dataset_id, artifact, format, filename FROM report_runs
        WHERE id = :id AND owner_id = :owner
    """),
            {"id": identifier, "owner": user.id},
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise HTTPException(404, "Report export not found.")
    authorized_dataset(connection, row["dataset_id"], user)
    return Response(
        bytes(row["artifact"]),
        media_type=MIME[row["format"]],
        headers={"Content-Disposition": f'attachment; filename="{row["filename"]}"'},
    )
