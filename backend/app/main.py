import logging
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlalchemy.exc import SQLAlchemyError

from app.access import SessionUser
from app.access import router as access_router
from app.analytics.customer import CustomerFilters, CustomerView, customer_analysis
from app.analytics.dashboard import Filters, filter_options, overview, search_sellers
from app.analytics.forecasting import ForecastFilters, forecast_analysis
from app.analytics.global_views import router as global_router
from app.analytics.sales import SalesFilters, SalesView, sales_analysis
from app.analytics.workspace import analyses
from app.assistant.api import router as assistant_router
from app.database import read_snapshot, settings
from app.datasets.global_sources import GLOBAL_SOURCES, global_source
from app.datasets.registry import (
    DEFAULT_DATASET,
    DatasetParameter,
    authorized_dataset,
    dataset_scope,
    describe,
    list_datasets,
    require_ready,
    visible_to,
)
from app.datasets.uploads import MAX_BYTES, UploadPlan, preview, process_upload
from app.demo_limits import DemoTraffic
from app.ingestion.profile import SourceError
from app.lineage.api import router as lineage_router
from app.portfolio import PortfolioFiles
from app.reporting.api import router as reporting_router
from app.scenarios.api import router as scenarios_router

logger = logging.getLogger(__name__)
app = FastAPI(
    title="CommerceIQ",
    version="0.1.0",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
)
Database = Annotated[Connection, Depends(read_snapshot)]
app.include_router(access_router)
app.include_router(reporting_router)
app.include_router(global_router)
app.include_router(assistant_router)
app.include_router(scenarios_router)
app.include_router(lineage_router)
ORIGINS = settings.allowed_origins
app.add_middleware(DemoTraffic)


@app.middleware("http")
async def protect_workspace(request: Request, call_next):
    if request.url.path.startswith("/api/"):
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            origin = request.headers.get("origin")
            if (origin and origin not in ORIGINS) or request.headers.get(
                "sec-fetch-site"
            ) == "cross-site":
                return JSONResponse(
                    {"detail": "This origin cannot change workspace data."}, status_code=403
                )
        response = await call_next(request)
        if request.url.path != "/api/health":
            response.headers["Cache-Control"] = "no-store"
        return response
    return await call_next(request)


@app.middleware("http")
async def limit_upload_size(request: Request, call_next):
    if (
        not settings.commerceiq_public_demo
        and request.method == "POST"
        and request.url.path.startswith("/api/datasets/upload/")
    ):
        length = request.headers.get("content-length", "")
        if not length.isascii() or not length.isdecimal():
            return JSONResponse(
                {"detail": "Upload requests require a content length."}, status_code=411
            )
        if len(length) > 10 or int(length) > MAX_BYTES + 32768:
            return JSONResponse({"detail": "Select a file of up to 20 MiB."}, status_code=413)
    return await call_next(request)


@app.exception_handler(SourceError)
async def source_error(_request: Request, exc: SourceError):
    return JSONResponse({"detail": str(exc)}, status_code=422)


@app.exception_handler(SQLAlchemyError)
async def database_error(_request: Request, exc: SQLAlchemyError):
    logger.error("Database request failed (%s)", type(exc).__name__)
    return JSONResponse(
        {"detail": "Database unavailable. Check PostgreSQL and run migrations."}, status_code=503
    )


@app.get("/api/health")
def health(connection: Database):
    connection.execute(text("SELECT 1"))
    return {"status": "ok"}


@app.get("/api/dataset")
def dataset(connection: Database, user: SessionUser, dataset: DatasetParameter = DEFAULT_DATASET):
    if dataset in GLOBAL_SOURCES:
        return global_source(connection, dataset, snapshot=True)
    return describe(
        connection, authorized_dataset(connection, dataset, user), include_snapshot=True
    )


@app.get("/api/datasets")
def datasets(connection: Database, user: SessionUser):
    return [
        describe(connection, entry)
        for entry in list_datasets(connection)
        if visible_to(entry, user)
    ] + [global_source(connection, key) for key in GLOBAL_SOURCES]


@app.get("/api/dashboard/filters")
def options(connection: Database, user: SessionUser, dataset: DatasetParameter = DEFAULT_DATASET):
    entry = authorized_dataset(connection, dataset, user)
    require_ready(entry)
    with dataset_scope(connection, entry.schema):
        return filter_options(connection)


@app.get("/api/dashboard/sellers")
def sellers(
    connection: Database,
    user: SessionUser,
    q: Annotated[str, Query(min_length=2, max_length=80)],
    dataset: DatasetParameter = DEFAULT_DATASET,
):
    entry = authorized_dataset(connection, dataset, user)
    require_ready(entry)
    with dataset_scope(connection, entry.schema):
        return search_sellers(connection, q.strip()) if len(q.strip()) >= 2 else []


@app.get("/api/dashboard")
def dashboard(connection: Database, user: SessionUser, filters: Annotated[Filters, Query()]):
    authorized_dataset(connection, filters.dataset, user)
    return overview(connection, filters)


@app.get("/api/analytics/{view}")
def analytics(
    connection: Database,
    user: SessionUser,
    view: Literal["segmentation", "cohorts", "forecasts", "statistics", "economics"],
    filters: Annotated[Filters, Query()],
):
    authorized_dataset(connection, filters.dataset, user)
    return analyses(connection, filters, view)


@app.get("/api/sales/{view}")
def sales(
    connection: Database,
    user: SessionUser,
    view: SalesView,
    filters: Annotated[SalesFilters, Query()],
):
    authorized_dataset(connection, filters.dataset, user)
    return sales_analysis(connection, filters, view)


@app.get("/api/forecast")
def forecast(connection: Database, user: SessionUser, filters: Annotated[ForecastFilters, Query()]):
    authorized_dataset(connection, filters.dataset, user)
    return forecast_analysis(connection, filters)


@app.get("/api/customer/{view}")
def customer(
    connection: Database,
    user: SessionUser,
    view: CustomerView,
    filters: Annotated[CustomerFilters, Query()],
):
    authorized_dataset(connection, filters.dataset, user)
    return customer_analysis(connection, filters, view)


def uploaded_file(file: UploadFile) -> tuple[bytes, str]:
    data = file.file.read(MAX_BYTES + 1)
    filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1]
    if len(filename) > 160 or any(ord(char) < 32 for char in filename):
        raise HTTPException(422, "Use a file name of up to 160 characters.")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Select a file of up to 20 MiB.")
    return data, filename


@app.post("/api/datasets/upload/preview")
def upload_preview(
    _user: SessionUser,
    file: Annotated[UploadFile, File()],
    sheet: Annotated[str | None, Form(max_length=31)] = None,
):
    return preview(*uploaded_file(file), sheet)


@app.post("/api/datasets/upload/{action}")
def uploaded_dataset(
    action: Literal["validate", "commit"],
    user: SessionUser,
    file: Annotated[UploadFile, File()],
    plan: Annotated[str, Form(max_length=8192)],
):
    try:
        config = UploadPlan.model_validate_json(plan)
    except ValidationError as exc:
        raise HTTPException(
            422, "Review the dataset name, currency, source type, and mapping."
        ) from exc
    return process_upload(*uploaded_file(file), config, commit=action == "commit", owner_id=user.id)


if settings.commerceiq_frontend_dist is not None:
    app.mount("/", PortfolioFiles(directory=settings.commerceiq_frontend_dist, html=True))
