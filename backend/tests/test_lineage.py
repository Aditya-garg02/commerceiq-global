import os
from contextlib import contextmanager
from hashlib import sha256
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.access import User
from app.database import read_snapshot
from app.lineage.api import csv_sample
from app.lineage.catalog import authorized_source, build


def descendants(graph, identifier):
    seen = {identifier}
    queue = [identifier]
    while queue:
        current = queue.pop()
        for edge in graph["edges"]:
            if edge["source"] == current and edge["target"] not in seen:
                seen.add(edge["target"])
                queue.append(edge["target"])
    return seen


def test_preview_checks_fingerprint_and_omits_free_text(tmp_path):
    directory = tmp_path / "olist"
    directory.mkdir()
    filename = "olist_order_reviews_dataset.csv"
    content = ("review_score,review_comment_message\n" + "4,note\n" * 10).encode()
    raw = directory / filename
    raw.write_bytes(content)
    entry = {"filename": filename, "sha256": sha256(content).hexdigest()}
    source = {"id": "olist", "snapshot": {"profile": {"files": {"order_reviews": entry}}}}
    result = csv_sample(source, "order_reviews", tmp_path)
    assert result["columns"] == ["review_score"]
    assert result["rows"] == [["4"]] * 8
    with pytest.raises(HTTPException, match="unavailable"):
        csv_sample(source | {"id": "custom-copy"}, "order_reviews", tmp_path)
    raw.write_text("different", encoding="utf-8")
    with pytest.raises(HTTPException, match="differs") as exc:
        csv_sample(source, "order_reviews", tmp_path)
    assert exc.value.status_code == 409


@pytest.mark.skipif(
    os.getenv("COMMERCEIQ_LINEAGE_TEST") != "1", reason="requires imported snapshots"
)
def test_lineage_has_scoped_storage_and_real_metric_dependencies():
    user = User(id=uuid4(), name="QA", email="qa@example.invalid", role="analyst")
    cases = {
        "olist": (7, "source:order_items.price", "metric:revenue"),
        "modern": (8, "column:order_items.cost_value", "metric:gross-profit"),
        "analytics-engineering": (5, "source:refunds.order_id", "metric:refund-rate"),
        "unctad": (1, "source:total.usd_millions", "metric:market-sales"),
    }
    with contextmanager(read_snapshot)() as connection:
        for dataset, (total, field, metric) in cases.items():
            graph = build(authorized_source(connection, user, dataset))
            assert graph["source"]["id"] == dataset
            assert graph["fingerprint"] and graph["source"]["imported_at"]
            assert len(graph["metrics"]) == total
            assert metric in descendants(graph, field)
            index = {node["id"]: node for node in graph["nodes"]}
            assert len(index) == len(graph["nodes"])
            assert all(
                edge["source"] in index and edge["target"] in index for edge in graph["edges"]
            )
            assert all(
                edge["source"] not in descendants(graph, edge["target"]) for edge in graph["edges"]
            )
            if dataset == "olist":
                impacts = descendants(graph, field)
                assert "metric:rfm" in impacts
                assert "report:revenue" in impacts
                assert "metric:customers" not in impacts and "metric:repeat-rate" not in impacts
            if dataset == "unctad":
                assert metric not in descendants(graph, "source:international.usd_millions")
                assert all(not node["id"].startswith("column:orders.") for node in graph["nodes"])
