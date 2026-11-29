"""Migrate, seed, and start the hosted CommerceIQ portfolio workspace."""

import argparse
import logging
import os
from pathlib import Path
from urllib.parse import urlsplit

import uvicorn
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.database import ROOT, engine, settings

DEMO_ORDERS = 75_000
DEMO_SEED = 20261128
BACKEND = Path(__file__).resolve().parents[1]
logger = logging.getLogger("commerceiq.cloud")


def migrate():
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "migrations"))
    command.upgrade(config, "head")


def require_neon():
    host = (settings.database_url.host or "").lower()
    if not settings.managed_database_url or not host.endswith(".neon.tech") or "-pooler." in host:
        raise ValueError(
            "Set DATABASE_URL to the direct connection string for the Neon demo branch."
        )


def seed_sources(raw: Path, *, database=engine):
    from app.datasets.global_load import NATIVE, load_snapshot
    from app.datasets.simulate import publish_simulation
    from app.datasets.warm import warm
    from app.ingestion.load import import_olist
    from app.ingestion.spec import SOURCES

    files = {
        "olist": [source.filename for source in SOURCES],
        "analytics_engineering": [f"{table}.csv" for table in NATIVE],
        "unctad": ["US_ECommerceTotal.csv", "US_ECommerceInternational.csv"],
    }
    missing = [
        f"{source}/{filename}"
        for source, filenames in files.items()
        for filename in filenames
        if not (raw / source / filename).is_file()
    ]
    if missing:
        raise ValueError("Missing input files: " + ", ".join(missing))

    import_olist(raw / "olist", database=database)
    load_snapshot("analytics-engineering", raw / "analytics_engineering", database=database)
    load_snapshot("unctad", raw / "unctad", database=database)
    publish_simulation(DEMO_ORDERS, DEMO_SEED, "modern", database=database, cloud_demo=True)
    for dataset in ("olist", "modern"):
        warm(dataset, database=database)

    with database.connect() as connection:
        size = connection.scalar(text("SELECT pg_database_size(current_database())"))
    print(f"Cloud demo sources ready. Database size: {size:,} bytes.")


def serve():
    origins = [urlsplit(value.strip()) for value in settings.commerceiq_allowed_origins.split(",")]
    if not settings.commerceiq_cookie_secure or not settings.commerceiq_public_demo:
        raise ValueError("Secure cookies and public demo mode must be enabled.")
    if any(
        origin.scheme != "https"
        or not origin.hostname
        or "." not in origin.hostname
        or "*" in origin.netloc
        or "@" in origin.netloc
        or origin.path
        or origin.query
        or origin.fragment
        for origin in origins
    ):
        raise ValueError("Set COMMERCEIQ_ALLOWED_ORIGINS to exact HTTPS origins.")
    port = int(os.getenv("PORT", "8000"))
    if not 1 <= port <= 65_535:
        raise ValueError("PORT must be between 1 and 65535.")
    migrate()
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    logger.info("Database migrations and connectivity verified.")
    uvicorn.run("app.main:app", host="0.0.0.0", port=port, workers=1, limit_concurrency=16)


def main():
    from app.ingestion.profile import SourceError

    logging.basicConfig(level=logging.INFO)
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    actions.add_parser("serve")
    seed = actions.add_parser("seed")
    seed.add_argument("--raw-dir", type=Path, default=ROOT / "data" / "raw")
    args = parser.parse_args()
    try:
        require_neon()
        if args.action == "serve":
            serve()
        else:
            migrate()
            seed_sources(args.raw_dir)
    except (ValueError, SourceError) as exc:
        parser.exit(1, f"{exc}\n")
    except SQLAlchemyError as exc:
        parser.exit(1, f"Cloud database operation failed ({type(exc).__name__}).\n")


if __name__ == "__main__":
    main()
