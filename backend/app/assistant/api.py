"""Authenticated conversation, planning, constrained query execution, and result exports."""

import json
from contextlib import contextmanager
from datetime import date
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.access import User, require_user
from app.assistant.catalog import (
    COMMON,
    MAX_ROWS,
    QUESTIONS,
    YEARS,
    Plan,
    compile_query,
    match_question,
    supported_questions,
)
from app.assistant.permissions import MARKET_COLUMNS, NATIVE_COLUMNS, READER, TRANSACTION_COLUMNS
from app.assistant.providers import available_provider, model_plan
from app.assistant.sql_guard import validate_sql
from app.database import read_snapshot, write_workspace
from app.datasets.global_sources import COUNTRIES, GLOBAL_SOURCES, require_global
from app.datasets.registry import (
    DATASET_PATTERN,
    DEFAULT_DATASET,
    DatasetParameter,
    authorized_dataset,
    current_schema,
    describe,
)
from app.reporting.builder import Report
from app.reporting.formats import MIME, csv_report, filename

router = APIRouter(prefix="/api/assistant", tags=["business assistant"])
read = contextmanager(read_snapshot)
write = contextmanager(write_workspace)
SourceId = Annotated[str, Field(pattern=DATASET_PATTERN)]
QuestionText = Annotated[str, Field(min_length=3, max_length=500)]


class SavedQuestion(BaseModel):
    model_config = {"extra": "forbid", "str_strip_whitespace": True}
    dataset: SourceId = DEFAULT_DATASET
    question: QuestionText


class Ask(SavedQuestion):
    start: date | None = None
    end: date | None = None
    previous_turn: UUID | None = None
    use_model: bool = False


def assistant_user(request: Request) -> User:
    # Authentication releases its pooled connection before planning or execution.
    with read() as connection:
        return require_user(request, connection)


Actor = Annotated[User, Depends(assistant_user)]


def source_for(connection, dataset: str, user: User):
    if dataset in GLOBAL_SOURCES:
        group = "market" if dataset == "unctad" else "international"
        source = require_global(connection, dataset)
        schema = current_schema(connection)
    else:
        entry = authorized_dataset(connection, dataset, user)
        group, schema = "transaction", entry.schema
        source = describe(connection, entry)
    if not schema or not source["ready"] or not source["coverage"]:
        raise HTTPException(422, "Import the selected dataset before asking questions.")
    options = supported_questions(group, bool(source["capabilities"].get("costs")))
    if group == "transaction":
        if not source["capabilities"].get("location"):
            options.pop("geography", None)
        if not source["capabilities"].get("categories"):
            options.pop("categories", None)
    return source, schema, group, options


def suggestions(options):
    return [{"intent": key, "question": item.prompt} for key, item in options.items()]


def question_scope(source, question: Ask, plan: Plan):
    first, last = (date.fromisoformat(source["coverage"][key]) for key in ("start", "end"))
    start, end = question.start or first, question.end or last
    explicit = sorted({int(year) for year in YEARS.findall(question.question)})
    if len(explicit) > (2 if plan.intent == "comparison" else 1):
        raise HTTPException(422, "Choose a single year, or exactly two years for a comparison.")
    if explicit:
        start = max(start, date(explicit[0], 1, 1))
        end = min(end, date(explicit[-1], 12, 31))
    if not first <= start <= end <= last:
        raise HTTPException(422, f"Use dates within the dataset coverage of {first} to {last}.")
    years = (start.year, end.year)
    if plan.intent == "comparison":
        if explicit and (len(explicit) != 2 or explicit[0] < start.year or explicit[-1] > end.year):
            raise HTTPException(422, "Both comparison years must fall within the selected dates.")
        years = tuple(explicit) if explicit else (end.year - 1, end.year)
        if years[0] < start.year:
            raise HTTPException(422, "Select dates with observations in two calendar years.")
        start = max(start, date(years[0], 1, 1))
    return start, end, years


def query_reader(connection, schema: str, group: str, statement: str, arguments: dict):
    allowed = {
        "transaction": TRANSACTION_COLUMNS,
        "market": MARKET_COLUMNS,
        "international": NATIVE_COLUMNS,
    }[group]
    validate_sql(statement, frozenset(allowed))
    guard = connection.begin_nested()
    try:
        connection.execute(
            text(
                "SELECT set_config('search_path', 'pg_catalog, ' || quote_ident(:schema) || ', pg_temp', true)"
            ),
            {"schema": schema},
        )
        connection.execute(text("SET LOCAL statement_timeout = '18s'"))
        connection.execute(text("SET LOCAL lock_timeout = '2s'"))
        connection.execute(text(f"SET LOCAL ROLE {READER}"))
        rows = connection.execute(text(statement), arguments).mappings().fetchmany(MAX_ROWS)
        return [dict(row) for row in rows]
    finally:
        guard.rollback()


@router.get("")
def workspace(user: Actor, dataset: DatasetParameter = DEFAULT_DATASET):
    params = {"owner": user.id, "dataset": dataset}
    with read() as connection:
        source, _, _, options = source_for(connection, dataset, user)
        history = connection.execute(
            text("""
            SELECT id, question, result, created_at FROM assistant_turns
            WHERE owner_id = :owner AND dataset_id = :dataset
            ORDER BY created_at DESC, id DESC LIMIT 20
        """),
            params,
        ).mappings()
        saved = connection.execute(
            text("""
            SELECT id, question, created_at FROM assistant_saved_questions
            WHERE owner_id = :owner AND dataset_id = :dataset
            ORDER BY created_at DESC LIMIT 100
        """),
            params,
        ).mappings()
        return {
            "source": source,
            "suggestions": suggestions(options),
            "provider": available_provider() if user.role != "guest" else None,
            "history": [dict(row) for row in history],
            "saved": [dict(row) for row in saved],
        }


@router.post("/ask")
def ask(question: Ask, user: Actor):
    scope = {"owner": user.id, "dataset": question.dataset, "question": question.question}
    previous = None
    with read() as connection:
        source, schema, group, options = source_for(connection, question.dataset, user)
        if question.previous_turn:
            previous = connection.execute(
                text("""
                SELECT result->>'intent' FROM assistant_turns
                WHERE id = :id AND owner_id = :owner AND dataset_id = :dataset
            """),
                scope | {"id": question.previous_turn},
            ).scalar_one_or_none()

    mode = "templates"
    fallback = None
    plan = match_question(question.question, previous)
    if question.use_model and user.role != "guest":
        proposed, mode_or_reason = model_plan(question.question, options, previous)
        if proposed:
            plan, mode = proposed, mode_or_reason
        else:
            fallback = mode_or_reason
    if plan is None or plan.intent not in options:
        reason = (
            f"{QUESTIONS[plan.intent].title} is unavailable for this source."
            if plan and plan.intent in QUESTIONS
            else "The question did not match an available analysis."
        )
        return {"clarification": reason, "suggestions": suggestions(options), "fallback": fallback}
    start, end, years = question_scope(source, question, plan)
    prepared = compile_query(group, plan, years)
    binds = COMMON | {
        "start": start,
        "end": end,
        "year": end.year,
        "prior_year": end.year - 1,
        "first_year": years[0],
        "second_year": years[1],
        "economies": list(COUNTRIES),
        "limit": MAX_ROWS if plan.intent == "monthly" else plan.limit,
    }
    try:
        with read() as connection:
            rows = query_reader(connection, schema, group, prepared.statement, binds)
    except DBAPIError as error:
        if getattr(error.orig, "sqlstate", None) == "57014":
            raise HTTPException(504, "Analysis timed out. Choose a shorter date range.") from error
        raise
    columns = prepared.columns()
    title = options[plan.intent].title
    if group == "market":
        start = date(end.year - 1 if plan.intent == "growth" else end.year, 1, 1)
        end = date(end.year, 12, 31)
    result = jsonable_encoder(
        {
            "source": {
                key: source[key]
                for key in ("id", "name", "source", "currency", "provenance", "imported_at")
            },
            "period": {"start": start, "end": end},
            "intent": plan.intent,
            "title": title,
            "mode": mode,
            "fallback": fallback,
            "definition": prepared.definition,
            "summary": (
                "No anomalies met the threshold. The rule requires six consecutive prior months."
                if not rows and plan.intent == "anomalies"
                else "No observations match this analysis and date range."
                if not rows
                else f"{rows[0]['label']} is first in the returned ranking."
                if plan.intent not in {"monthly", "comparison", "anomalies"}
                else f"{len(rows)} observed records match the selected analysis."
            ),
            "columns": columns,
            "rows": rows,
            "unit": prepared.unit,
            "chart": prepared.chart,
            "sql": prepared.statement.strip(),
            "parameters": {key: binds[key] for key in text(prepared.statement).compile().params},
            "suggestions": suggestions(
                {key: item for key, item in options.items() if key != plan.intent}
            )[:3],
        }
    )
    identifier = uuid4()
    with write() as connection:
        connection.execute(
            text("""
                SELECT pg_advisory_xact_lock(hashtext(CAST(:owner AS text)), hashtext(:dataset))
            """),
            scope,
        )
        stored = connection.execute(
            text("""
            INSERT INTO assistant_turns (id, owner_id, dataset_id, question, result)
            VALUES (:id, :owner, :dataset, :question, CAST(:result AS jsonb)) RETURNING created_at
        """),
            scope | {"id": identifier, "result": json.dumps(result)},
        ).scalar_one()
        connection.execute(
            text("""
            DELETE FROM assistant_turns WHERE id IN (
                SELECT id FROM assistant_turns WHERE owner_id = :owner AND dataset_id = :dataset
                ORDER BY created_at DESC, id DESC OFFSET 100
            )
        """),
            scope,
        )
    return {"id": identifier, "question": question.question, "result": result, "created_at": stored}


@router.post("/saved", status_code=201)
def save(question: SavedQuestion, user: Actor):
    with write() as connection:
        source_for(connection, question.dataset, user)
        params = {"owner": user.id, "dataset": question.dataset, "question": question.question}
        connection.execute(
            text("""
                SELECT pg_advisory_xact_lock(hashtext(CAST(:owner AS text)), hashtext(:dataset))
            """),
            params,
        )
        count = connection.execute(
            text("""
            SELECT count(*) FROM assistant_saved_questions WHERE owner_id = :owner AND dataset_id = :dataset
        """),
            params,
        ).scalar_one()
        if count >= 100:
            raise HTTPException(409, "Remove a saved question before adding another.")
        connection.execute(
            text("""
            INSERT INTO assistant_saved_questions (id, owner_id, dataset_id, question)
            VALUES (:id, :owner, :dataset, :question)
            ON CONFLICT (owner_id, dataset_id, question) DO NOTHING
        """),
            params | {"id": uuid4()},
        )
    return {"saved": True}


@router.delete("/saved/{identifier}", status_code=204)
def remove(identifier: UUID, user: Actor):
    with write() as connection:
        connection.execute(
            text("""
            DELETE FROM assistant_saved_questions WHERE id = :id AND owner_id = :owner
        """),
            {"id": identifier, "owner": user.id},
        )


@router.get("/history/{identifier}/export/{format}")
def export(identifier: UUID, format: Literal["csv"], user: Actor):
    with read() as connection:
        turn = (
            connection.execute(
                text("""
            SELECT dataset_id, result FROM assistant_turns WHERE id = :id AND owner_id = :owner
        """),
                {"id": identifier, "owner": user.id},
            )
            .mappings()
            .one_or_none()
        )
        if turn is None:
            raise HTTPException(404, "Assistant result not found.")
        source_for(connection, turn["dataset_id"], user)
    result = turn["result"]
    scope = result["source"] | {"period": result["period"], "filters": {}}
    scope["currency"] = {
        "percent": "Percent",
        "usd-millions": "USD millions",
    }.get(result["unit"], scope["currency"])
    report = Report(
        result["title"],
        scope,
        [col["label"] for col in result["columns"]],
        [[row.get(col["key"]) for col in result["columns"]] for row in result["rows"]],
        [result["summary"]],
        [],
        [result["definition"]],
        None,
    )
    return Response(
        csv_report(report),
        media_type=MIME[format],
        headers={"Content-Disposition": f'attachment; filename="{filename(report, format)}"'},
    )
