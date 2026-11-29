import os
from contextlib import contextmanager
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import text

from app.access import User
from app.assistant.api import Ask, query_reader, question_scope, source_for
from app.assistant.catalog import COMMON, Plan, compile_query, match_question, supported_questions
from app.assistant.permissions import MARKET_COLUMNS, NATIVE_COLUMNS, READER, TRANSACTION_COLUMNS
from app.assistant.providers import PROVIDERS, model_plan, ollama_endpoint
from app.assistant.sql_guard import validate_sql
from app.database import read_snapshot, settings
from app.datasets.global_sources import COUNTRIES


def test_template_planner_and_coverage():
    plan = match_question("Show the five worst-performing product categories")
    assert plan.intent == "categories" and plan.lowest and plan.limit == 5
    assert match_question("Which country has the highest market growth?").intent == "growth"
    assert match_question("What about 2024?", previous="geography").intent == "geography"
    assert match_question("How should I restructure my company?") is None
    source = {"coverage": {"start": "2023-01-03", "end": "2025-11-01"}}
    question = Ask(question="Compare monthly revenue in 2023 and 2025")
    assert question_scope(source, question, Plan(intent="comparison")) == (
        date(2023, 1, 3),
        date(2025, 11, 1),
        (2023, 2025),
    )


@pytest.mark.parametrize(
    "group,tables",
    [
        ("transaction", TRANSACTION_COLUMNS),
        ("market", MARKET_COLUMNS),
        ("international", NATIVE_COLUMNS),
    ],
)
def test_every_registered_query_uses_approved_selects(group, tables):
    for intent in supported_questions(group, costed=group != "market"):
        for lowest in (False, True):
            query = compile_query(group, Plan(intent=intent, lowest=lowest), (2023, 2024))
            validate_sql(query.statement, frozenset(tables))


@pytest.mark.parametrize(
    "statement",
    [
        "SELECT count(*) FROM workspace_users LIMIT 5",
        "SELECT count(*) FROM pg_catalog.pg_roles LIMIT 5",
        "SELECT 1",
        "SELECT 1 LIMIT 1; SELECT 2 LIMIT 1",
        "SELECT order_id FROM orders LIMIT 1 FOR UPDATE",
        "SELECT set_config('statement_timeout', '0', true) LIMIT 1",
    ],
)
def test_guard_rejects_unapproved_statements(statement):
    with pytest.raises((TypeError, ValueError)):
        validate_sql(statement, frozenset(TRANSACTION_COLUMNS))


def test_provider_output_is_validated(monkeypatch):
    monkeypatch.setattr(settings, "commerceiq_assistant_provider", "ollama")
    monkeypatch.setattr(settings, "commerceiq_assistant_model", "test-model")
    options = supported_questions("market", False)
    monkeypatch.setitem(PROVIDERS, "ollama", lambda _: '{"intent":"growth","limit":5}')
    assert model_plan("Find the leading growth market", options, None)[0].intent == "growth"
    monkeypatch.setitem(PROVIDERS, "ollama", lambda _: '{"intent":"growth","sql":"SELECT 1"}')
    assert model_plan("Find the leading growth market", options, None)[0] is None
    assert ollama_endpoint("http://127.0.0.1:11434") == "http://127.0.0.1:11434/api/chat"
    with pytest.raises(ValueError):
        ollama_endpoint("https://example.org:11434")


@pytest.mark.skipif(
    os.getenv("COMMERCEIQ_ASSISTANT_TEST") != "1", reason="requires imported snapshots"
)
def test_restricted_reader_reconciles_actual_snapshots():
    user = User(id=uuid4(), email="test@example.invalid", name="Test analyst", role="analyst")
    with contextmanager(read_snapshot)() as connection:
        grants = connection.execute(
            text("""
            SELECT has_table_privilege(:role, 'workspace_users', 'SELECT'),
                has_table_privilege(:role, 'assistant_turns', 'SELECT'),
                has_column_privilege(:role, 'orders', 'order_id', 'SELECT'),
                has_table_privilege(:role, 'orders', 'INSERT')
        """),
            {"role": READER},
        ).one()
        assert tuple(grants) == (False, False, True, False)
        for dataset, intent, expected in [
            ("unctad", "geography", Decimal("12407740.75")),
            ("analytics-engineering", "margin", None),
            ("olist", "cohorts", None),
            ("olist", "segments", None),
            ("modern", "comparison", None),
        ]:
            source, schema, group, _ = source_for(connection, dataset, user)
            plan = Plan(intent=intent)
            start, end, years = question_scope(
                source, Ask(dataset=dataset, question="example"), plan
            )
            query = compile_query(group, plan, years)
            rows = query_reader(
                connection,
                schema,
                group,
                query.statement,
                COMMON
                | {
                    "start": start,
                    "end": end,
                    "year": end.year,
                    "prior_year": end.year - 1,
                    "economies": list(COUNTRIES),
                    "first_year": years[0],
                    "second_year": years[1],
                    "limit": 5,
                },
            )
            assert 0 < len(rows) <= 12
            if expected is not None:
                assert rows[0]["value"] == expected
            assert connection.execute(
                text("SELECT current_user <> :role"), {"role": READER}
            ).scalar_one()
