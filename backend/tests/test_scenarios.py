import os
from contextlib import contextmanager
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.access import User
from app.database import read_snapshot
from app.main import app
from app.scenarios.baseline import load_baseline
from app.scenarios.model import Assumptions, Reference, calculate


def reference(**changes):
    return Reference.model_validate(
        {
            "units": 100,
            "price": 100,
            "cost": 40,
            "discount": None,
            "refund": None,
            "returning_share": 25,
        }
        | changes
    )


def test_scenario_profit_break_even_roi_and_sensitivity():
    result = calculate(
        reference(),
        Assumptions(
            price=120,
            discount=10,
            refund=5,
            shipping=8,
            fixed=180,
            marketing=600,
            acquisition=20,
            retention=-20,
        ),
    )
    expected = result["cases"]["expected"]
    assert result["cases"]["downside"]["units"] == 94
    assert expected["units"] == 110
    assert result["cases"]["upside"]["units"] == 127
    assert expected["gross"] == Decimal(13200)
    assert expected["net"] == Decimal(11286)
    assert expected["gross_profit"] == Decimal(6886)
    assert expected["contribution_unit"] == Decimal("54.60")
    assert expected["operating_profit"] == Decimal(5226)
    assert expected["break_even"] == 15
    assert result["profit_change"]["amount"] == Decimal(706)
    assert result["revenue_change"]["amount"] == Decimal(1786)
    assert result["marketing_roi"].quantize(Decimal("0.01")) == Decimal("117.67")
    assert result["sensitivity"][2]["cells"][2] == expected["operating_profit"]
    assert result["sensitivity"][0]["cells"][2] < expected["operating_profit"]
    assert result["sensitivity"][4]["cells"][2] > expected["operating_profit"]


@pytest.mark.parametrize("cost", [None, 100, 110])
def test_break_even_unavailable_without_positive_contribution(cost):
    actual = calculate(reference(cost=cost), Assumptions(fixed=500))
    assert actual["cases"]["expected"]["break_even"] is None
    if cost is None:
        assert actual["cases"]["expected"]["gross_profit"] is None
        assert actual["cases"]["expected"]["net"] == 10_000


def test_reference_sales_preserved_without_historical_discounts():
    result = calculate(reference(), Assumptions(discount=10))
    assert result["baseline"]["net"] == 10_000
    assert result["cases"]["expected"]["net"] == 9_000
    no_units = calculate(reference(units=0, price=None, returning_share=None), Assumptions())
    assert no_units["revenue_change"]["percent"] is None
    assert no_units["marketing_roi"] is None


def test_scenario_api_requires_sign_in(monkeypatch):
    monkeypatch.setitem(app.dependency_overrides, read_snapshot, lambda: None)
    client = TestClient(app)
    assert (
        client.post(
            "/api/scenarios/calculate",
            json={
                "reference": reference().model_dump(mode="json"),
                "assumptions": {},
            },
        ).status_code
        == 401
    )


@pytest.mark.skipif(
    os.getenv("COMMERCEIQ_SCENARIO_TEST") != "1", reason="requires imported snapshots"
)
def test_scenario_reference_reconciles_imports_and_rejects_market_aggregates():
    user = User(id=uuid4(), name="QA", email="qa@example.invalid", role="analyst")
    with contextmanager(read_snapshot)() as connection:
        olist = load_baseline(connection, user, "olist")
        assert olist["observed"]["sales"] == Decimal("13221498.11")
        assert olist["reference"].cost is None and olist["reference"].refund is None
        ae = load_baseline(connection, user, "analytics-engineering")
        assert ae["observed"]["sales"] == Decimal("58719861.14")
        assert ae["reference"].cost > 0 and ae["reference"].discount > 0
        assert ae["reference"].refund is None
        modern = load_baseline(connection, user, "modern")
        assert modern["reference"].cost > 0
        assert modern["reference"].refund > 0
        category = load_baseline(connection, user, "olist", category=olist["categories"][0])
        assert 0 < category["reference"].units < olist["reference"].units
        with pytest.raises(HTTPException, match="UNCTAD"):
            load_baseline(connection, user, "unctad")
        with pytest.raises(HTTPException, match="dates within"):
            load_baseline(connection, user, "olist", start=date(2026, 1, 1))
