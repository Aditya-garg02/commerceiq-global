"""Validate and atomically load the nine local Olist CSV files."""

import argparse
import hashlib
import json
from pathlib import Path

from psycopg import Error as PsycopgError
from psycopg import sql
from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError

from app.database import engine
from app.ingestion.profile import DEFAULT_SOURCE, SourceError, digest, profile, read_rows
from app.ingestion.spec import SOURCES


def import_olist(source_dir: Path, database: Engine = engine, progress=print) -> bool:
    report = profile(source_dir)
    checksums = {name: details["sha256"] for name, details in report["files"].items()}
    fingerprint = hashlib.sha256(json.dumps(checksums, sort_keys=True).encode()).hexdigest()
    with database.begin() as connection:
        connection.execute(text("SELECT pg_advisory_xact_lock(140811035, 1)"))
        existing = connection.execute(text("SELECT fingerprint FROM olist_snapshot")).scalar()
        if existing == fingerprint:
            return False
        if existing is not None:
            raise SourceError(
                "A different Olist snapshot is already present. Use a separate database."
            )
        for source in SOURCES:
            path = source_dir / source.filename
            copy_sql = sql.SQL("COPY {} ({}) FROM STDIN").format(
                sql.Identifier(source.table),
                sql.SQL(", ").join(sql.Identifier(column.name) for column in source.columns),
            )
            count = 0
            with (
                connection.connection.driver_connection.cursor() as cursor,
                cursor.copy(copy_sql) as copy,
            ):
                for row in read_rows(path, source):
                    copy.write_row(row)
                    count += 1
            if (
                digest(path) != checksums[source.table]
                or count != report["files"][source.table]["rows"]
            ):
                raise SourceError(f"{source.filename}: source changed after validation")
            progress(f"{source.table}: {count:,} rows staged")
        connection.execute(text("REFRESH MATERIALIZED VIEW customer_first_purchases"))
        connection.execute(
            text(
                "INSERT INTO olist_snapshot VALUES (1, :fingerprint, now(), cast(:profile AS jsonb))"
            ),
            {"fingerprint": fingerprint, "profile": json.dumps(report)},
        )
        connection.execute(text("ANALYZE"))
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    args = parser.parse_args()
    try:
        imported = import_olist(args.source)
    except (SourceError, OSError) as exc:
        parser.exit(1, f"Import failed: {exc}\n")
    except (SQLAlchemyError, PsycopgError) as exc:
        error = getattr(exc, "orig", exc)
        message = getattr(getattr(error, "diag", None), "message_primary", None)
        parser.exit(1, f"Database import failed: {message or type(error).__name__}\n")
    print("Olist snapshot committed." if imported else "This Olist snapshot is already imported.")


if __name__ == "__main__":
    main()
