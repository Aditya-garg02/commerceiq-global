"""Precompute exact full-history dashboard and analytics results for one dataset."""

import argparse
import json

from fastapi.encoders import jsonable_encoder
from sqlalchemy import text

from app.analytics.customer import CUSTOMER_CACHE, CustomerFilters, customer_analysis
from app.analytics.dashboard import Filters, overview
from app.analytics.workspace import analyses
from app.database import engine
from app.datasets.cache import get_cache, store_cache
from app.datasets.registry import dataset_scope, require_ready, resolve_dataset

VIEWS = (
    "dashboard",
    "segmentation",
    "cohorts",
    "forecasts",
    "statistics",
    "economics",
    *CUSTOMER_CACHE,
)


def warm(dataset_id: str, views=VIEWS, *, database=engine, progress=print):
    for view in views:
        with database.begin() as connection:
            connection.execute(text("SET LOCAL statement_timeout = '120s'"))
            connection.execute(text("SET LOCAL work_mem = '24MB'"))
            connection.execute(text("SET LOCAL jit = off"))
            entry = resolve_dataset(connection, dataset_id)
            require_ready(entry)
            with dataset_scope(connection, entry.schema):
                cached = get_cache(connection, view)
            if cached is not None:
                progress(f"{dataset_id}: {view} already cached")
                continue
            filters = Filters(dataset=dataset_id)
            if view in CUSTOMER_CACHE:
                customer_view, grain = CUSTOMER_CACHE[view]
                value = customer_analysis(
                    connection, CustomerFilters(dataset=dataset_id, grain=grain), customer_view
                )
            elif view == "dashboard":
                value = overview(connection, filters)
            else:
                value = analyses(connection, filters, view)
            with dataset_scope(connection, entry.schema):
                store_cache(connection, view, json.dumps(jsonable_encoder(value)))
        progress(f"{dataset_id}: {view} cached")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--dataset", default="modern")
    cli.add_argument("--view", choices=VIEWS)
    args = cli.parse_args()
    warm(args.dataset, (args.view,) if args.view else VIEWS)


if __name__ == "__main__":
    main()
