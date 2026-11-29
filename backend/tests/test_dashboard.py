import asyncio
import csv
import importlib
import os
from decimal import Decimal
from io import BytesIO
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from alembic import command
from alembic.config import Config
from openpyxl import load_workbook
from psycopg import sql
from sqlalchemy import create_engine, text
from test_dataset_files import CSV, plan

from app.access import User, require_user
from app.analytics.customer import CustomerFilters, customer_analysis
from app.analytics.dashboard import Filters, overview
from app.analytics.sales import SalesFilters, sales_analysis
from app.analytics.workspace import analyses
from app.database import engine, read_snapshot, write_workspace
from app.datasets.registry import describe, list_datasets
from app.datasets.simulate import publish_simulation
from app.datasets.uploads import process_upload
from app.ingestion import load
from app.ingestion.profile import SourceError
from app.ingestion.spec import SOURCES
from app.main import app

pytestmark = pytest.mark.skipif(
    os.getenv("COMMERCEIQ_INTEGRATION") != "1",
    reason="set COMMERCEIQ_INTEGRATION=1 to exercise a migrated PostgreSQL test schema",
)


def test_customer_workspaces_reconcile_value_and_unobservable_cohort_cells(fixture_orders):
    full = CustomerFilters(inactive_days=14)
    overview_data = customer_analysis(fixture_orders, full, "overview")
    assert overview_data["summary"] == {
        "customers": 1,
        "first_time": 1,
        "returning": 0,
        "repeat_buyers": 1,
        "repeat_rate": 100,
        "average_orders": 3,
        "average_spend": 87.5,
        "sales": 87.5,
    }
    assert overview_data["regions"][0]["state"] == "SP"
    assert sum(row["intervals"] for row in overview_data["intervals"]) == 2
    february = CustomerFilters(start="2018-02-01", end="2018-02-28")
    filtered = customer_analysis(fixture_orders, february, "overview")
    assert filtered["summary"]["returning"] == 1 and filtered["summary"]["first_time"] == 0
    segment = customer_analysis(fixture_orders, full, "segments")
    assert segment["segments"][0]["label"] == "Loyal customers"
    assert segment["rows"][0]["monetary"] == 87.5
    assert segment["rows"][0]["frequency"] == 3
    risk = customer_analysis(
        fixture_orders, CustomerFilters(end="2018-02-27", inactive_days=14), "risk"
    )
    assert risk["activity"][0]["label"] == "Above threshold"
    monthly = customer_analysis(fixture_orders, full, "retention")
    assert monthly["cohorts"][0]["second_purchase_days"] == 30
    assert [(cell["age"], cell["buyers"], cell["revenue"]) for cell in monthly["cells"]] == [
        (0, 1, 5),
        (1, 1, 82.5),
    ]
    assert monthly["cells"][1]["revenue_retention"] == 1650
    weekly = customer_analysis(fixture_orders, CustomerFilters(grain="week"), "retention")
    assert weekly["cohorts"][0]["cohort"] == "2018-01-01"
    assert weekly["cells"][-1]["age"] == 7
    partial = customer_analysis(fixture_orders, CustomerFilters(end="2018-02-27"), "retention")
    assert [cell["age"] for cell in partial["cells"]] == [0]


@pytest.fixture
def database():
    # Use an isolated schema and roll back each fixture. Leave the imported snapshot untouched.
    schema = "test_commerceiq_" + uuid4().hex
    with engine.begin() as connection:
        connection.execute(text(f"CREATE SCHEMA {schema}"))
    test_engine = create_engine(engine.url, connect_args={"options": f"-c search_path={schema}"})
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    import app.database

    try:
        with pytest.MonkeyPatch.context() as patch:
            patch.setattr(app.database, "engine", test_engine)
            command.upgrade(config, "head")
        yield test_engine
    finally:
        with test_engine.begin() as cleanup:
            if cleanup.execute(text("SELECT to_regclass('dataset_registry')")).scalar():
                schemas = cleanup.execute(
                    text("SELECT schema_name FROM dataset_registry")
                ).scalars()
                with cleanup.connection.driver_connection.cursor() as cursor:
                    for isolated in schemas:
                        cursor.execute(
                            sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(isolated))
                        )
        test_engine.dispose()
        with engine.begin() as connection:
            connection.execute(text(f"DROP SCHEMA {schema} CASCADE"))


@pytest.fixture
def fixture_orders(database):
    with database.connect() as connection:
        transaction = connection.begin()
        seed = (
            """INSERT INTO olist_snapshot VALUES
            (1, 'fixture', now(), '{"coverage":{"start":"2018-01-01","end":"2018-02-28"}}')""",
            """INSERT INTO customers VALUES
            ('c1','repeat','00001','city','SP'), ('c2','repeat','00001','city','SP'),
            ('c3','repeat','00001','city','SP'), ('c4','other','00002','city','RJ'),
            ('c5','other','00002','city','RJ')""",
            """INSERT INTO sellers VALUES ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','00001','city','SP')""",
            """INSERT INTO categories VALUES ('books','books'), ('games','games')""",
            """INSERT INTO products (product_id, product_category_name) VALUES
            ('p1','books'), ('p2','games')""",
            """INSERT INTO orders (order_id, customer_id, order_status, order_purchase_timestamp,
            order_delivered_customer_date, order_estimated_delivery_date) VALUES
            ('prior','c1','delivered','2018-01-06','2018-01-08','2018-01-09'),
            ('o1','c2','delivered','2018-02-05','2018-02-07 17:30','2018-02-07'),
            ('o2','c3','delivered','2018-02-28 23:59:59','2018-03-04','2018-03-03'),
            ('o3','c4','canceled','2018-02-18',NULL,'2018-02-19'),
            ('o4','c5','unavailable','2018-02-19',NULL,'2018-02-20')""",
            """INSERT INTO order_items VALUES
            ('prior',1,'p1','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','2018-01-01',5,2),
            ('o1',1,'p1','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','2018-01-01',20,3),
            ('o1',2,'p2','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','2018-01-01',50,4),
            ('o2',1,'p1','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','2018-01-01',12.5,2),
            ('o3',1,'p1','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','2018-01-01',77,0)""",
            """INSERT INTO order_payments VALUES
            ('o1',1,'credit_card',1,50), ('o1',2,'voucher',1,27), ('o2',1,'credit_card',1,14.5)""",
            """INSERT INTO order_reviews (review_id, order_id, review_score, review_creation_date,
            review_answer_timestamp) VALUES
            ('reused','o1',5,'2018-02-09','2018-02-09'),
            ('reused','o1',1,'2018-02-09','2018-02-10'),
            ('review2','o2',5,'2018-03-05','2018-03-06')""",
        )
        for statement in seed:
            connection.execute(text(statement))
        connection.execute(text("REFRESH MATERIALIZED VIEW customer_first_purchases"))
        yield connection
        transaction.rollback()


def test_filters_periods_revenue_and_customer_grain(fixture_orders):
    bounds = {"start": "2018-02-01", "end": "2018-02-28"}
    result = overview(fixture_orders, Filters(**bounds))
    assert result["current"]["sales"] == 82.5
    assert result["current"]["orders"] == 4
    assert result["current"]["units"] == 3
    assert result["current"]["aov"] == 41.25
    assert result["current"]["customers"] == 2
    assert result["current"]["repeat_rate"] == 100
    assert result["current"]["retention_rate"] == 100
    assert result["current"]["review_score"] == 4
    assert result["current"]["cancellation_rate"] == 25
    assert result["previous"]["sales"] == 5
    assert sum(row["sales"] for row in result["trend"]) == 82.5
    assert sum(row["orders"] for row in result["trend"]) == 4
    filtered = overview(fixture_orders, Filters(**bounds, category="books", payment="voucher"))
    assert filtered["current"]["sales"] == 20
    assert filtered["current"]["orders"] == 1
    assert filtered["categories"][0]["label"] == "books"
    canceled = overview(fixture_orders, Filters(**bounds, status="canceled"))
    assert (canceled["current"]["sales"], canceled["current"]["orders"]) == (0, 1)
    assert sum(Decimal(str(row["sales"])) for row in result["categories"]) == Decimal("82.5")


def test_acquisition_delivery_and_aligned_comparison(fixture_orders):
    bounds = {"start": "2018-02-01", "end": "2018-02-28"}
    result = overview(fixture_orders, Filters(**bounds))
    current, prior = result["current"], result["previous"]
    assert (current["new_buyers"], current["returning_buyers"]) == (0, 1)
    assert (prior["new_buyers"], prior["returning_buyers"]) == (1, 0)
    assert (current["prior_buyers"], current["retained_buyers"]) == (1, 1)
    assert (current["on_time_deliveries"], current["late_deliveries"]) == (1, 1)
    assert current["on_time_rate"] == 50
    compare_rows = {row["date"]: row for row in result["comparison_trend"]}
    assert compare_rows["2018-02-03"]["sales"] == 5
    assert compare_rows["2018-02-03"]["new_buyers"] == 1
    assert sum(row["sales"] for row in compare_rows.values()) == prior["sales"]
    current_rows = {row["date"]: row for row in result["trend"]}
    assert current_rows["2018-02-03"]["retention_rate"] == 0
    assert current_rows["2018-02-05"]["retention_rate"] is None

    filtered = overview(fixture_orders, Filters(**bounds, category="games"))
    assert filtered["current"]["new_buyers"] == 0
    assert filtered["current"]["returning_buyers"] == 1
    assert filtered["current"]["prior_buyers"] == 0
    assert filtered["current"]["retention_rate"] is None
    assert filtered["current"]["sales"] == 50

    unobserved = overview(fixture_orders, Filters())
    assert unobserved["current"]["prior_buyers"] is None
    assert unobserved["comparison_trend"] is None


def test_api_validation_and_real_query(fixture_orders):
    def connection_override():
        yield fixture_orders

    async def check_api():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get("/api/dashboard", params={"state": "SP"})
            assert response.status_code == 200
            assert response.json()["current"]["sales"] == 87.5
            assert response.json()["comparison"] is None
            assert (await client.get("/api/dashboard?start=2020-01-01")).status_code == 422
            assert (await client.get("/api/dashboard?payment=invalid%20method")).status_code == 422
            assert (await client.get("/api/dashboard?unsupported=123")).status_code == 422

    app.dependency_overrides[read_snapshot] = connection_override
    app.dependency_overrides[require_user] = lambda: User(
        id=uuid4(),
        email="reader@example.invalid",
        name="Reader",
        role="admin",
    )
    try:
        asyncio.run(check_api())
    finally:
        app.dependency_overrides.clear()


def test_copy_rolls_back_on_failure_and_reruns_safely(database, tmp_path, monkeypatch):
    customer, person, seller, product, order, review = (char * 32 for char in "abcdef")
    timestamp = "2018-02-01 08:00:00"
    rows = {
        "categories": ("livros", "books"),
        "customers": (customer, person, "00001", "city", "SP"),
        "sellers": (seller, "00001", "city", "SP"),
        "products": (product, "livros", 12, 12, 1, 300, 10, 10, 10),
        "orders": (
            order,
            customer,
            "delivered",
            timestamp,
            timestamp,
            timestamp,
            timestamp,
            timestamp,
        ),
        "order_items": (order, 1, product, seller, timestamp, "46.95", "3.00"),
        "order_payments": (order, 1, "credit_card", 1, "49.95"),
        "order_reviews": (review, order, 5, "", "", timestamp, timestamp),
        "geolocation": ("00001", -22.1, -43.2, "city", "SP"),
    }
    for source in SOURCES:
        with (tmp_path / source.filename).open("w", encoding="utf-8", newline="") as file:
            writer = csv.writer(file)
            writer.writerow([column.source or column.name for column in source.columns])
            writer.writerow(rows[source.table])
    original = load.read_rows

    def interrupted(path, source):
        yield from original(path, source)
        if source.table == "order_items":
            raise SourceError("interrupted COPY")

    with monkeypatch.context() as patch:
        patch.setattr(load, "read_rows", interrupted)
        with pytest.raises(SourceError, match="interrupted COPY"):
            load.import_olist(tmp_path, database, progress=lambda _message: None)
    with database.connect() as connection:
        assert connection.execute(text("SELECT count(*) FROM customers")).scalar_one() == 0
        assert connection.execute(text("SELECT count(*) FROM olist_snapshot")).scalar_one() == 0
        assert (
            connection.execute(text("SELECT count(*) FROM customer_first_purchases")).scalar_one()
            == 0
        )
    assert load.import_olist(tmp_path, database, progress=lambda _message: None)
    assert not load.import_olist(tmp_path, database)
    with database.connect() as connection:
        result = overview(connection, Filters())["current"]
        assert result["sales"] == 46.95
        assert result["new_buyers"] == 1


def test_generated_and_custom_sources_are_isolated(database):
    assert publish_simulation(130, 70, "modern", database=database, progress=lambda _: None)
    assert not publish_simulation(130, 70, "modern", database=database, progress=lambda _: None)
    upload = process_upload(CSV, "orders.csv", plan(), commit=True, database=database)
    assert upload["valid"]
    custom_id = upload["dataset_id"]
    assert (
        process_upload(CSV, "orders.csv", plan(), commit=True, database=database)["dataset_id"]
        == custom_id
    )
    with database.begin() as connection:
        sources = {entry.id: describe(connection, entry) for entry in list_datasets(connection)}
        assert sources["olist"]["ready"] is False
        assert sources["modern"]["record_count"] == 130
        assert sources["modern"]["provenance"] == "synthetic"
        assert sources[custom_id]["record_count"] == 2
        custom = overview(connection, Filters(dataset=custom_id))
        assert custom["currency"] == "USD"
        assert custom["current"]["sales"] == 54
        assert custom["current"]["units"] == 4
        assert custom["current"]["customers"] == 1
        assert overview(connection, Filters(dataset="modern"))["current"]["orders"] == 130
        assert connection.execute(text("SELECT count(*) FROM orders")).scalar_one() == 0
        for view in ("segmentation", "cohorts", "forecasts", "statistics", "economics"):
            assert analyses(connection, Filters(dataset="modern"), view)["dataset"] == "modern"
        result = analyses(connection, Filters(dataset=custom_id), "economics")["financial"]
        assert result["gross_profit"] == Decimal(26)
        assert result["net_sales"] == Decimal(51)


def test_multipart_publish_and_lookup_through_api(database, monkeypatch):
    module = importlib.import_module("app.main")
    monkeypatch.setattr(
        module,
        "process_upload",
        lambda *args, **kwargs: process_upload(
            *args,
            **kwargs,
            database=database,
        ),
    )

    def connection_override():
        with database.begin() as connection:
            yield connection

    async def check():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            credentials = {
                "name": "Workspace Owner",
                "email": "owner@example.invalid",
                "password": "local test only 7f894!",
            }
            assert (await client.get("/api/datasets")).status_code == 401
            denied = await client.post(
                "/api/auth/setup", json=credentials, headers={"Origin": "https://example.invalid"}
            )
            assert denied.status_code == 403
            created = await client.post("/api/auth/setup", json=credentials)
            assert created.status_code == 201 and "HttpOnly" in created.headers["set-cookie"]
            assert (await client.post("/api/auth/setup", json=credentials)).status_code == 409
            analyst = credentials | {"name": "Private analyst", "email": "other@example.invalid"}
            assert (await client.post("/api/auth/users", json=analyst)).status_code == 201
            file = {"file": ("orders.csv", CSV, "text/csv")}
            response = await client.post("/api/datasets/upload/preview", files=file)
            assert response.json()["rows"][0][0] == "order-1"
            response = await client.post(
                "/api/datasets/upload/commit", files=file, data={"plan": plan().model_dump_json()}
            )
            assert response.status_code == 200
            dataset_id = response.json()["dataset_id"]
            result = (await client.get("/api/dashboard", params={"dataset": dataset_id})).json()
            assert result["currency"] == "USD" and result["current"]["sales"] == 54
            assert result["provenance"] == "synthetic"
            assert (
                await client.get("/api/dashboard", params={"dataset": "missing"})
            ).status_code == 404
            config = {
                "title": "Workshop summary",
                "report_type": "executive",
                "filters": {"dataset": dataset_id},
                "columns": ["metric", "value"],
            }
            preview = await client.post("/api/reports/preview", json=config)
            assert preview.status_code == 200
            assert preview.json()["rows"][0] == ["Delivered product sales (USD)", 54]
            assert (await client.post("/api/reports/saved", json=config)).status_code == 201
            runs = {}
            for extension, prefix in (
                ("pdf", b"%PDF-"),
                ("xlsx", b"PK"),
                ("csv", b"\xef\xbb\xbf"),
                ("png", b"\x89PNG"),
            ):
                exported = await client.post("/api/reports/export/" + extension, json=config)
                assert exported.status_code == 201, exported.text
                identifier = exported.json()["id"]
                runs[extension] = "/api/reports/history/" + identifier + "/file"
                artifact = await client.get(runs[extension])
                assert artifact.content.startswith(prefix)
                assert "synthetic" in artifact.headers["content-disposition"]
                if extension == "xlsx":
                    workbook = load_workbook(BytesIO(artifact.content), data_only=True)
                    assert workbook["Detail"]["B2"].value == 54
                    assert workbook["Overview"]["B4"].value == "SYNTHETIC DATA"
                    workbook.close()
            personal = (await client.get("/api/reports")).json()
            assert len(personal["history"]) == 4 and len(personal["saved"]) == 1
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as other:
                assert (
                    await other.post(
                        "/api/auth/login",
                        json={
                            "email": analyst["email"],
                            "password": analyst["password"],
                        },
                    )
                ).status_code == 200
                assert (
                    await other.get("/api/dashboard", params={"dataset": dataset_id})
                ).status_code == 404
                assert (
                    await other.get("/api/customer/value", params={"dataset": dataset_id})
                ).status_code == 404
                assert (await other.get(runs["pdf"])).status_code == 404
                assert (await other.get("/api/reports")).json() == {"saved": [], "history": []}
                assert (await other.post("/api/auth/users", json=analyst)).status_code == 403
            assert (await client.post("/api/auth/logout")).status_code == 204
            assert (await client.get(runs["pdf"])).status_code == 401
            incorrect = {"email": analyst["email"], "password": "wrong-password"}
            for _ in range(8):
                denied = await client.post("/api/auth/login", json=incorrect)
                assert denied.status_code == 401
            limited = await client.post("/api/auth/login", json=incorrect)
            assert limited.status_code == 429
            assert limited.headers["retry-after"] == "300"

    app.dependency_overrides[read_snapshot] = connection_override
    app.dependency_overrides[write_workspace] = connection_override
    try:
        asyncio.run(check())
    finally:
        app.dependency_overrides.clear()


def test_sales_workspaces_reconcile_with_known_order_items(fixture_orders):
    filters = SalesFilters(start="2018-02-01", end="2018-02-28")
    revenue = sales_analysis(fixture_orders, filters, "revenue")
    assert revenue["rows"][0]["sales"] == 82.5
    assert sum(row["sales"] for row in revenue["categories"]) == 82.5
    products = sales_analysis(fixture_orders, filters, "products")
    assert products["total"] == 2 and products["rows"][0]["sales"] == 50
    assert products["rows"][-1]["cumulative_share"] == 100
    geography = sales_analysis(fixture_orders, filters, "geography")
    assert geography["rows"][0]["state"] == "SP" and geography["rows"][0]["orders"] == 2
    orders = sales_analysis(fixture_orders, filters, "orders")
    assert sum(row["orders"] for row in orders["statuses"]) == 4
    assert sum(row["amount"] for row in orders["payments"]) == 91.5
    sellers = sales_analysis(fixture_orders, filters, "sellers")
    assert sellers["top_five_share"] == 100 and sellers["rows"][0]["sales"] == 82.5
