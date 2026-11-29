"""Deterministic, unit-based scenario economics."""

from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal
from typing import Annotated

from pydantic import BaseModel, Field

ZERO = Decimal(0)
ONE = Decimal(1)
HUNDRED = Decimal(100)
Money = Annotated[Decimal, Field(ge=0, le=10**12)]
Rate = Annotated[Decimal, Field(ge=0, le=100)]
Shift = Annotated[Decimal, Field(ge=-100, le=1000)]
Units = Annotated[int, Field(ge=0, le=10**12, strict=True)]


class Reference(BaseModel):
    model_config = {"extra": "forbid"}
    units: Units
    price: Money | None
    discount: Rate | None
    cost: Money | None
    refund: Rate | None
    returning_share: Rate | None


class Assumptions(BaseModel):
    model_config = {"extra": "forbid"}
    price: Money | None = None
    discount: Rate | None = None
    cost: Money | None = None
    refund: Rate | None = None
    demand: Units | None = None
    shipping: Money = ZERO
    marketing: Money = ZERO
    fixed: Money = ZERO
    acquisition: Shift = ZERO
    retention: Shift = ZERO
    demand_band: Rate = Decimal(15)


def percentage(value, denominator):
    return HUNDRED * value / denominator if denominator else None


def with_default(value, default):
    return default if value is None else value


def economics(units, price, discount, refund, cost, shipping, marketing, fixed):
    gross = units * price if price is not None else None
    markdowns = gross * discount / HUNDRED if gross is not None else None
    sales = gross - markdowns if gross is not None else None
    refunds = sales * refund / HUNDRED if sales is not None else None
    net = sales - refunds if sales is not None else None
    goods = units * cost if cost is not None else None
    gross_profit = net - goods if net is not None and goods is not None else None
    shipping_total = units * shipping
    contribution = gross_profit - shipping_total if gross_profit is not None else None
    profit = contribution - marketing - fixed if contribution is not None else None
    effective = (
        price * (ONE - discount / HUNDRED) * (ONE - refund / HUNDRED) if price is not None else None
    )
    per_unit = effective - cost - shipping if effective is not None and cost is not None else None
    break_even = (
        int(((fixed + marketing) / per_unit).to_integral_value(rounding=ROUND_CEILING))
        if per_unit is not None and per_unit > ZERO
        else None
    )
    return {
        "units": units,
        "gross": gross,
        "discounts": markdowns,
        "refunds": refunds,
        "net": net,
        "product_cost": goods,
        "shipping": shipping_total,
        "gross_profit": gross_profit,
        "gross_margin": percentage(gross_profit, net) if gross_profit is not None else None,
        "contribution": contribution,
        "contribution_unit": per_unit,
        "fixed": fixed,
        "marketing": marketing,
        "operating_profit": profit,
        "break_even": break_even,
    }


def change(current, baseline):
    if current is None or baseline is None:
        return {"amount": None, "percent": None}
    return {
        "amount": current - baseline,
        "percent": percentage(current - baseline, baseline) if baseline > ZERO else None,
    }


def count(value):
    return int(value.to_integral_value(rounding=ROUND_HALF_UP))


def calculate(reference: Reference, assumptions: Assumptions):
    price = with_default(assumptions.price, reference.price)
    discount = with_default(assumptions.discount, with_default(reference.discount, ZERO))
    refund = with_default(assumptions.refund, with_default(reference.refund, ZERO))
    cost = with_default(assumptions.cost, reference.cost)
    mix = reference.returning_share / HUNDRED if reference.returning_share is not None else None
    demand = Decimal(with_default(assumptions.demand, reference.units))
    if mix is not None:
        demand *= (
            ONE + ((ONE - mix) * assumptions.acquisition + mix * assumptions.retention) / HUNDRED
        )

    def estimate(units, unit_price=price):
        return economics(
            count(units),
            unit_price,
            discount,
            refund,
            cost,
            assumptions.shipping,
            assumptions.marketing,
            assumptions.fixed,
        )

    baseline = economics(
        reference.units,
        with_default(reference.price, price),
        with_default(reference.discount, ZERO),
        with_default(reference.refund, refund),
        with_default(reference.cost, cost),
        assumptions.shipping,
        ZERO,
        assumptions.fixed,
    )
    downside, upside = (
        ONE - assumptions.demand_band / HUNDRED,
        ONE + assumptions.demand_band / HUNDRED,
    )
    cases = {
        "downside": estimate(demand * downside),
        "expected": estimate(demand),
        "upside": estimate(demand * upside),
    }
    expected = cases["expected"]
    increments = change(expected["contribution"], baseline["contribution"])
    roi = (
        percentage(increments["amount"] - assumptions.marketing, assumptions.marketing)
        if assumptions.marketing and increments["amount"] is not None and reference.units
        else None
    )
    demand_steps = [downside, (ONE + downside) / 2, ONE, (ONE + upside) / 2, upside]
    price_steps = [Decimal("0.8"), Decimal("0.9"), ONE, Decimal("1.1"), Decimal("1.2")]
    sensitivity = [
        {
            "price_change": (factor - ONE) * HUNDRED,
            "price": price * factor if price is not None else None,
            "cells": [
                estimate(demand * level, price * factor if price is not None else None)[
                    "operating_profit"
                ]
                for level in demand_steps
            ],
        }
        for factor in price_steps
    ]
    return {
        "baseline": baseline,
        "cases": cases,
        "revenue_change": change(expected["net"], baseline["net"]),
        "profit_change": change(expected["operating_profit"], baseline["operating_profit"]),
        "marketing_roi": roi,
        "sensitivity": sensitivity,
        "demand_steps": [count(demand * level) for level in demand_steps],
    }
