from datetime import date

from app.analytics.forecasting import ForecastFilters, accuracy, advance, evaluate


def test_naive_walk_forward_uses_only_prior_periods():
    values = [40, 64, 0, 90, 84, 110, 0, 122, 95, 138, 142, 200]
    rows = [
        {"date": date(2024, i + 1, 1), "sales": value, "complete": True}
        for i, value in enumerate(values)
    ]
    data = evaluate(rows, ForecastFilters(grain="month", horizon=2))
    assert data["predictions"][0]["date"] == date(2025, 1, 1)
    assert data["predictions"][1]["sales"] == 200
    for point in data["residuals"]:
        assert point["estimate"] == values[point["date"].month - 2]
    assert accuracy([{"actual": 0, "estimate": 10}])["mape"] is None


def test_sparse_history_and_calendar_boundary():
    data = evaluate(
        [{"date": date(2024, 1, 1), "sales": 10, "complete": False}], ForecastFilters(model="arima")
    )
    assert data["predictions"] == [] and data["selected"]["reason"]
    assert advance(date(2024, 10, 1), "quarter") == date(2025, 1, 1)
