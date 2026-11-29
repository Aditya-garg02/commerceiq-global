"""Forecasts with complete calendar buckets, walk-forward validation, and provenance."""

import math
import warnings
from datetime import date, timedelta
from statistics import fmean
from typing import Literal

from fastapi import HTTPException
from pydantic import Field
from statsmodels.tools.sm_exceptions import ConvergenceWarning
from statsmodels.tsa.arima.model import ARIMA
from statsmodels.tsa.holtwinters import ExponentialSmoothing, SimpleExpSmoothing

from app.analytics.dashboard import Filters
from app.analytics.sales import SERIES, Grain, parameters
from app.database import settings
from app.datasets.registry import dataset_scope, require_ready, resolve_dataset

Model = Literal[
    "naive", "seasonal_naive", "moving_average", "exponential", "holt_winters", "arima", "sarima"
]
MODELS = {
    "naive": ("Naïve", "Carries the last complete period forward."),
    "seasonal_naive": ("Seasonal naïve", "Repeats the most recent full seasonal cycle."),
    "moving_average": ("Moving average", "Uses the mean of the last three complete periods."),
    "exponential": (
        "Exponential smoothing",
        "Fits a level with greater weight on recent observations.",
    ),
    "holt_winters": ("Holt–Winters", "Fits additive seasonality and a damped trend."),
    "arima": ("ARIMA (1,1,0)", "Models first differences and one autoregressive lag."),
    "sarima": (
        "Seasonal ARIMA",
        "Adds a seasonal autoregressive lag with a fitted seasonal cycle.",
    ),
}
SEASONS = {"day": 7, "week": 52, "month": 12, "quarter": 4, "year": 0}
MIN_TRAIN = {"naive": 3, "moving_average": 3, "exponential": 6, "arima": 14}


class ForecastFilters(Filters):
    model: Model = "naive"
    grain: Grain = "month"
    horizon: int = Field(3, ge=1, le=24)


def advance(current: date, grain: str) -> date:
    if grain in {"day", "week"}:
        return current + timedelta(days=1 if grain == "day" else 7)
    absolute = current.year * 12 + current.month - 1 + {"month": 1, "quarter": 3, "year": 12}[grain]
    return date(absolute // 12, absolute % 12 + 1, 1)


def minimum(model: str, cycle: int) -> int:
    if model == "seasonal_naive":
        return max(4, cycle + 1)
    if model in {"holt_winters", "sarima"}:
        return max(12, 2 * cycle + (2 if model == "sarima" else 0))
    return MIN_TRAIN[model]


def unavailable(model: str, observations: int, cycle: int) -> str | None:
    if model in {"seasonal_naive", "holt_winters", "sarima"} and not cycle:
        return "Choose a time aggregation with a seasonal cycle."
    if model == "sarima" and cycle > 12:
        return "Use daily, monthly, or quarterly buckets for the seasonal ARIMA model."
    if model in {"arima", "sarima"} and observations > 500:
        return "Choose a shorter training range or a coarser aggregation for ARIMA."
    required = minimum(model, cycle) + 1
    return (
        f"Requires {required} complete periods including a validation period."
        if observations < required
        else None
    )


def fit(values: list[float], model: str, horizon: int, cycle: int, intervals=False):
    lower = upper = None
    scale = (
        max(max(values), 1) if model in {"exponential", "holt_winters", "arima", "sarima"} else 1
    )
    values = [value / scale for value in values]
    if model == "naive":
        predicted = [values[-1]] * horizon
    elif model == "seasonal_naive":
        predicted = [values[-cycle + i % cycle] for i in range(horizon)]
    elif model == "moving_average":
        predicted = [fmean(values[-3:])] * horizon
    elif model == "exponential":
        result = SimpleExpSmoothing(values, initialization_method="estimated").fit()
        predicted = result.forecast(horizon)
    elif model == "holt_winters":
        result = ExponentialSmoothing(
            values,
            trend="add",
            damped_trend=True,
            seasonal="add",
            seasonal_periods=cycle,
            initialization_method="estimated",
        ).fit()
        predicted = result.forecast(horizon)
    else:
        seasonal = (1, 0, 0, cycle) if model == "sarima" else (0, 0, 0, 0)
        result = ARIMA(values, order=(1, 1, 0), seasonal_order=seasonal).fit(
            method_kwargs={"maxiter": 60}
        )
        future = result.get_forecast(horizon)
        predicted = future.predicted_mean
        if intervals:
            bounds = future.conf_int(alpha=0.2)
            lower, upper = bounds[:, 0], bounds[:, 1]

    def normalize(sequence):
        if sequence is None:
            return None
        if not all(math.isfinite(float(value)) for value in sequence):
            raise ValueError("The model produced an undefined forecast.")
        return [max(0.0, float(value) * scale) for value in sequence]

    return normalize(predicted), normalize(lower), normalize(upper)


def accuracy(points: list[dict]) -> dict:
    errors = [point["actual"] - point["estimate"] for point in points]
    relative = [
        abs(error / point["actual"])
        for error, point in zip(errors, points, strict=True)
        if point["actual"] != 0
    ]
    return {
        "mae": round(fmean(map(abs, errors)), 2),
        "rmse": round(math.sqrt(fmean(error * error for error in errors)), 2),
        "mape": round(100 * fmean(relative), 2) if relative else None,
        "mape_observations": len(relative),
        "observations": len(errors),
    }


def evaluate(rows, filters: ForecastFilters):
    history = [
        {"date": row["date"], "sales": float(row["sales"])} for row in rows if row["complete"]
    ]
    values = [row["sales"] for row in history]
    cycle = SEASONS[filters.grain]
    n = len(values)
    any_sales = any(values)
    comparison, available = [], []
    for key, (label, definition) in MODELS.items():
        reason = unavailable(key, n, cycle)
        if not reason and not any_sales:
            reason = "The selected periods have no delivered sales."
        computed = not reason and (
            key in {"naive", "seasonal_naive", "moving_average", "exponential"}
            or key == filters.model
        )
        if computed:
            available.append(key)
        comparison.append(
            {
                "model": key,
                "label": label,
                "definition": definition,
                "reason": reason,
                "accuracy": None,
            }
        )

    origin = max(n - 6, *(minimum(model, cycle) for model in available), 0)
    predictions, residuals = [], []
    interval = None
    for row in comparison:
        model = row["model"]
        if model not in available:
            continue
        try:
            with warnings.catch_warnings():
                warnings.filterwarnings("error", category=ConvergenceWarning)
                points = []
                for index in range(origin, n):
                    predicted, _, _ = fit(values[:index], model, 1, cycle)
                    points.append(
                        {
                            "date": history[index]["date"],
                            "actual": values[index],
                            "estimate": round(predicted[0], 2),
                        }
                    )
                row["accuracy"] = accuracy(points)
                if model == filters.model:
                    forecasts, lower, upper = fit(
                        values, model, filters.horizon, cycle, intervals=True
                    )
                    interval = 80 if lower is not None else None
                    residuals = [
                        point | {"residual": round(point["actual"] - point["estimate"], 2)}
                        for point in points
                    ]
                    next_date = history[-1]["date"]
                    for i, value in enumerate(forecasts):
                        next_date = advance(next_date, filters.grain)
                        predictions.append(
                            {
                                "date": next_date,
                                "sales": round(value, 2),
                                "lower": round(lower[i], 2) if lower else None,
                                "upper": round(upper[i], 2) if upper else None,
                            }
                        )
        except (ValueError, ArithmeticError, ConvergenceWarning):
            row["reason"], row["accuracy"] = (
                "The model did not fit reliably in this training range.",
                None,
            )
    selected = next(row for row in comparison if row["model"] == filters.model)
    baseline = next(row for row in comparison if row["model"] == "naive")["accuracy"]
    score = selected["accuracy"]
    performance = None
    if score and baseline and filters.model != "naive":
        diff = round(score["mae"] - baseline["mae"], 2)
        performance = {"difference": diff, "better": diff < 0, "baseline": "Naïve"}
    seasonal = []
    if cycle and history:
        for position in range(cycle):
            sample = values[position::cycle]
            if sample:
                seasonal.append(
                    {
                        "position": position + 1,
                        "average": round(fmean(sample), 2),
                        "observations": len(sample),
                    }
                )
    return {
        "history": history,
        "predictions": predictions,
        "models": comparison,
        "residuals": residuals,
        "selected": selected,
        "interval": interval,
        "comparison": performance,
        "seasonal": seasonal,
        "training_start": history[0]["date"] if history else None,
        "training_end": history[-1]["date"] if history else None,
        "observations": n,
    }


def forecast_analysis(connection, filters: ForecastFilters):
    entry = resolve_dataset(connection, filters.dataset)
    require_ready(entry)
    with dataset_scope(connection, entry.schema):
        params, dates = parameters(connection, filters, filters.grain)
        rows = [dict(row) for row in connection.execute(SERIES, params).mappings()]
    if settings.commerceiq_public_demo and len(rows) > 200:
        raise HTTPException(
            422,
            "The public demo supports up to 200 forecast periods. Use monthly aggregation or a shorter date range.",
        )
    return evaluate(rows, filters) | {
        "dataset": entry.id,
        "provenance": entry.provenance,
        "currency": entry.currency,
        "grain": filters.grain,
        "period": dates["period"],
    }
