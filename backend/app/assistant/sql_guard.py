"""Validate compiled PostgreSQL queries independently of the question planner."""

import re
from functools import lru_cache

from pglast import ast, parse_sql

BIND = re.compile(r"(?<!:):([a-z_][a-z_0-9]*)")
FUNCTIONS = frozenset(
    {
        "abs",
        "avg",
        "bool_or",
        "btrim",
        "coalesce",
        "count",
        "date_trunc",
        "extract",
        "floor",
        "generate_series",
        "jsonb_agg",
        "jsonb_to_recordset",
        "lag",
        "lower",
        "max",
        "md5",
        "min",
        "percent_rank",
        "rank",
        "round",
        "row_number",
        "rtrim",
        "starts_with",
        "stddev_samp",
        "sum",
        "timezone",
        "to_jsonb",
        "upper",
    }
)


def descendants(node):
    if isinstance(node, ast.Node):
        yield node
        for attribute in node:
            yield from descendants(getattr(node, attribute))
    elif isinstance(node, (tuple, list)):
        for item in node:
            yield from descendants(item)


@lru_cache(maxsize=32)
def validate_sql(statement: str, tables: frozenset[str]) -> None:
    parameters: dict[str, int] = {}
    normalized = BIND.sub(
        lambda match: "$" + str(parameters.setdefault(match[1], len(parameters) + 1)),
        statement,
    )
    parsed = parse_sql(normalized)
    if len(parsed) != 1 or not isinstance(parsed[0].stmt, ast.SelectStmt):
        raise ValueError("An analytical query must be a single SELECT.")
    root = parsed[0].stmt
    if root.limitCount is None:
        raise ValueError("An analytical query requires a result limit.")
    nodes = tuple(descendants(root))
    derived = {node.ctename for node in nodes if isinstance(node, ast.CommonTableExpr)}
    for node in nodes:
        if isinstance(node, ast.SelectStmt) and (node.intoClause or node.lockingClause):
            raise ValueError("Read-only queries cannot create or lock relations.")
        if isinstance(node, (ast.InsertStmt, ast.UpdateStmt, ast.DeleteStmt, ast.MergeStmt)):
            raise TypeError("Read-only queries cannot contain writes.")
        if isinstance(node, ast.RangeVar) and (
            node.catalogname or node.schemaname or node.relname not in tables | derived
        ):
            raise ValueError("The query refers to an unapproved relation.")
        if isinstance(node, ast.FuncCall):
            name = tuple(part.sval for part in node.funcname)
            if not (name[-1] in FUNCTIONS and name[:-1] in {(), ("pg_catalog",)}):
                raise ValueError("The query refers to an unapproved function.")
