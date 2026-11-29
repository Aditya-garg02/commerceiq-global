"""Exact, versioned full-history results for immutable dataset snapshots."""

from sqlalchemy import text
from sqlalchemy.engine import Connection

CACHE_REVISION = 1


def get_cache(connection: Connection, view: str) -> dict | None:
    return connection.execute(
        text("""
        SELECT c.payload FROM snapshot_analytics_cache c
        JOIN olist_snapshot s ON s.fingerprint = c.fingerprint
        WHERE c.view = :view AND c.revision = :revision
    """),
        {"view": view, "revision": CACHE_REVISION},
    ).scalar_one_or_none()


def full_history(filters, params: dict, profile: dict) -> bool:
    coverage = profile["coverage"]
    return (
        params["start"].isoformat() == coverage["start"]
        and params["end"].isoformat() == coverage["end"]
        and all(
            getattr(filters, key) is None
            for key in (
                "category",
                "state",
                "seller",
                "product",
                "status",
                "payment",
            )
        )
    )


def store_cache(connection: Connection, view: str, payload: str):
    connection.execute(
        text("""
        INSERT INTO snapshot_analytics_cache(view, revision, fingerprint, payload)
        SELECT :view, :revision, fingerprint, CAST(:payload AS jsonb) FROM olist_snapshot WHERE id = 1
        ON CONFLICT (view, revision, fingerprint)
        DO UPDATE SET payload = EXCLUDED.payload
    """),
        {"view": view, "revision": CACHE_REVISION, "payload": payload},
    )
