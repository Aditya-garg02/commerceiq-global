"""Read-only lineage endpoints and fingerprint-checked local CSV samples."""

import csv
from hashlib import file_digest
from io import TextIOWrapper
from itertools import islice
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy.engine import Connection

from app.access import SessionUser
from app.database import ROOT, read_snapshot
from app.datasets.global_load import SOURCES as GLOBAL_FOLDERS
from app.datasets.registry import DEFAULT_DATASET, DatasetParameter
from app.lineage.catalog import BUILTIN_FILES, authorized_source, build

router = APIRouter(prefix="/api/lineage", tags=["data lineage"])
Database = Annotated[Connection, Depends(read_snapshot)]


@router.get("")
def lineage(connection: Database, user: SessionUser, dataset: DatasetParameter = DEFAULT_DATASET):
    return build(authorized_source(connection, user, dataset))


def csv_sample(source, key, root=ROOT / "data" / "raw"):
    filename = BUILTIN_FILES.get(source["id"], {}).get(key)
    snapshot = source["snapshot"]
    entry = snapshot["profile"]["files"].get(key, {}) if snapshot else {}
    if not filename or filename != entry.get("filename"):
        raise HTTPException(404, "A retained source file is unavailable.")
    directory = (root / GLOBAL_FOLDERS.get(source["id"], "olist")).resolve()
    file = (directory / filename).resolve()
    if file.parent != directory:
        raise HTTPException(404, "A retained source file is unavailable.")
    try:
        with file.open("rb") as handle:
            fingerprint = file_digest(handle, "sha256").hexdigest()
            if fingerprint != entry["sha256"]:
                raise HTTPException(409, "The local file differs from the imported snapshot.")
            handle.seek(0)
            with TextIOWrapper(handle, encoding="utf-8-sig", newline="") as stream:
                reader = csv.DictReader(stream)
                columns = [
                    column
                    for column in (reader.fieldnames or [])
                    if column not in {"review_comment_title", "review_comment_message"}
                ]
                rows = [
                    [(record.get(column) or "")[:160] for column in columns]
                    for record in islice(reader, 8)
                ]
    except (OSError, UnicodeError, csv.Error) as exc:
        raise HTTPException(404, "A retained source file is unavailable.") from exc
    return {"filename": filename, "columns": columns, "rows": rows}


@router.get("/preview/{file_key}")
def preview(
    file_key: Annotated[str, Path(pattern=r"^[a-z_]{1,40}$")],
    connection: Database,
    user: SessionUser,
    dataset: DatasetParameter = DEFAULT_DATASET,
):
    return csv_sample(authorized_source(connection, user, dataset), file_key)
