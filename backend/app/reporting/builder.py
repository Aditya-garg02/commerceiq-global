"""Construct report tables and chart data from scoped workspace results."""

from dataclasses import dataclass
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field, field_validator

from app.access import User
from app.analytics.dashboard import Filters, overview, query_params
from app.analytics.forecasting import ForecastFilters, Model, forecast_analysis
from app.analytics.sales import Grain, SalesFilters, sales_analysis
from app.analytics.workspace import analyses
from app.datasets.registry import authorized_dataset, dataset_scope, describe, require_ready

ReportType = Literal["executive", "sales", "segmentation", "cohorts", "forecast", "quality"]
ChartType = Literal["none", "line", "bar"]
MAX_ROWS = 2400
REPORTS = {
    "executive": ("Executive summary", {"metric": "Metric", "value": "Value"}),
    "sales": (
        "Sales performance",
        {
            "date": "Period start",
            "sales": "Product sales",
            "orders": "Orders",
            "aov": "Average order value",
            "growth": "Period growth (%)",
            "year_growth": "Year growth (%)",
            "moving_average": "Moving average",
            "cumulative": "Cumulative sales",
        },
    ),
    "segmentation": (
        "Customer segmentation",
        {
            "segment": "Segment",
            "customers": "Buyers",
            "average_recency": "Avg. recency days",
            "average_orders": "Avg. orders",
            "average_spend": "Avg. spend",
            "sales": "Product sales",
        },
    ),
    "cohorts": (
        "Cohort retention",
        {
            "cohort": "Cohort month",
            "cohort_size": "Cohort size",
            "age": "Months after purchase",
            "buyers": "Retained buyers",
            "retention": "Retention (%)",
        },
    ),
    "forecast": (
        "Forecasting report",
        {
            "date": "Period start",
            "series": "Series",
            "sales": "Product sales",
            "lower": "Lower bound",
            "upper": "Upper bound",
        },
    ),
    "quality": (
        "Data quality",
        {
            "filename": "Source file",
            "rows": "Stored rows",
            "missing": "Missing values",
            "duplicates": "Duplicate rows",
            "orphans": "Orphan relationships",
        },
    ),
}


class ReportConfig(BaseModel):
    model_config = {"extra": "forbid"}
    title: str = Field(min_length=1, max_length=100)
    report_type: ReportType
    filters: Filters
    columns: list[str] | None = Field(None, min_length=1, max_length=12)
    chart: ChartType = "line"
    grain: Grain = "month"
    forecast_model: Model = "naive"
    horizon: int = Field(3, ge=1, le=24)

    @field_validator("title")
    @classmethod
    def display_title(cls, value):
        if not value.strip() or not value.isprintable():
            raise ValueError("Enter a printable report title.")
        return value.strip()


@dataclass
class Report:
    title: str
    scope: dict
    headings: list[str]
    rows: list[list]
    findings: list[str]
    actions: list[str]
    limitations: list[str]
    chart: dict | None

    def preview(self):
        return {
            "title": self.title,
            "scope": self.scope,
            "headings": self.headings,
            "row_count": len(self.rows),
            "rows": self.rows[:14],
            "findings": self.findings,
            "actions": self.actions,
            "limitations": self.limitations,
            "chart": self.chart,
        }


def validate_scope(connection, config: ReportConfig, user: User):
    entry = authorized_dataset(connection, config.filters.dataset, user)
    require_ready(entry)
    choices = REPORTS[config.report_type][1]
    columns = config.columns or list(choices)
    if len(set(columns)) != len(columns) or any(column not in choices for column in columns):
        raise HTTPException(422, "Select distinct report columns from the available metrics.")
    with dataset_scope(connection, entry.schema):
        _, dates, _ = query_params(connection, config.filters)
    return entry, dates["period"], columns


def analyze(connection, cfg: ReportConfig, source, period: dict):
    scope = cfg.filters
    currency = source["currency"]
    kind = cfg.report_type
    chart_label = ""
    points = []
    findings = []
    actions = []
    limits = [
        "Results reflect the selected snapshot and filters. Amounts use the dataset currency."
    ]
    if source["provenance"] == "synthetic":
        limits.append("This dataset contains simulated transactions.")
    if kind == "executive":
        data = overview(connection, scope)
        current = data["current"]
        rows = [
            {"metric": label, "value": current[key]}
            for key, label in (
                ("sales", "Delivered product sales (" + currency + ")"),
                ("orders", "Orders"),
                ("customers", "Distinct customers"),
                ("aov", "Average order value (" + currency + ")"),
                ("units", "Delivered units"),
                ("repeat_rate", "Repeat buyers (%)"),
                ("retention_rate", "Prior-period retention (%)"),
                ("review_score", "Average review"),
                ("cancellation_rate", "Canceled orders (%)"),
                ("delivery_days", "Delivery days"),
                ("on_time_rate", "On-time deliveries (%)"),
            )
        ]
        findings.append(
            f"{current['orders']:,} orders and {current['customers']:,} distinct customers matched."
        )
        if data["previous"] is not None:
            change = current["sales"] - data["previous"]["sales"]
            findings.append(
                f"Delivered product sales changed by {currency} {change:,.2f} from the prior equal-length period."
            )
        actions.append(
            "Use the sales and order reports to check which categories and statuses contribute to the result."
        )
        chart_label = "Delivered product sales (" + currency + ")"
        points = [{"label": point["date"], "value": point["sales"]} for point in data["trend"]]
    elif kind == "sales":
        data = sales_analysis(
            connection, SalesFilters(**scope.model_dump(), grain=cfg.grain), "revenue"
        )
        rows = data["rows"]
        chart_label = "Delivered product sales (" + currency + ")"
        points = [{"label": row["date"], "value": row["sales"]} for row in rows]
        findings.append(
            f"Selected product sales total {currency} {sum(float(row['sales']) for row in rows):,.2f}."
        )
        if data["categories"]:
            leader = data["categories"][0]
            findings.append(
                f"{leader['label']} leads the selected categories at {currency} {leader['sales']:,.2f}."
            )
            actions.append(
                f"Inspect units and order counts for {leader['label']} before interpreting the sales change."
            )
        limits.append(
            "Comparisons require complete, nonzero baseline periods. Sales exclude freight."
        )
    elif kind in {"segmentation", "cohorts"}:
        data = analyses(connection, scope, kind)
        rows = data["rows"]
        if rows and kind == "segmentation":
            lead = rows[0]
            findings.append(
                f"{lead['segment']} is the largest segment at {lead['customers']:,} buyers."
            )
            actions.append(
                "Compare average order count and spend before planning outreach to inactive buyers."
            )
            chart_label = "Buyers by segment"
            points = [{"label": row["segment"], "value": row["customers"]} for row in rows]
        elif rows:
            acquired = [row for row in rows if row["age"] == 0]
            findings.append(f"{len(acquired)} observed monthly cohorts are included.")
            actions.append(
                "Compare cohorts at the same age to account for differences in observation time."
            )
            chart_label = "Observed acquisition cohort size"
            points = [
                {"label": row["cohort"], "value": row["cohort_size"]} for row in reversed(acquired)
            ]
            limits.append("Unobserved cohort months do not appear in the detail table.")
    elif kind == "forecast":
        data = forecast_analysis(
            connection,
            ForecastFilters(
                **scope.model_dump(),
                grain=cfg.grain,
                model=cfg.forecast_model,
                horizon=cfg.horizon,
            ),
        )
        rows = [row | {"series": "Observed"} for row in data["history"]] + [
            row | {"series": "Forecast estimate"} for row in data["predictions"]
        ]
        chart_label = "Observed sales and forecast estimates (" + currency + ")"
        points = [
            {
                "label": row["date"],
                "value": row["sales"],
                "estimate": row["series"] == "Forecast estimate",
            }
            for row in rows
        ]
        if data["selected"]["accuracy"]:
            error = data["selected"]["accuracy"]
            findings.append(
                f"{data['selected']['label']} had a walk-forward MAE of {currency} {error['mae']:,.2f} over {error['observations']} periods."
            )
            actions.append(
                "Compare validation error with the naïve baseline before acting on predicted values."
            )
        else:
            findings.append(
                data["selected"]["reason"] or "This selection provides no validated forecast."
            )
        limits.append("Forecasts are estimates. Training uses complete observed periods only.")
    else:
        profile = source["snapshot"]["profile"]
        rows = [
            {
                "filename": file["filename"],
                "rows": file["rows"],
                "missing": sum(col.get("missing", 0) for col in file["columns"]),
                "duplicates": file["duplicate_rows"],
                "orphans": sum(ref.get("orphans", 0) for ref in file.get("relationships", [])),
            }
            for file in profile.get("files", {}).values()
        ]
        findings.append(f"{len(rows)} normalized tables or source files were profiled.")
        if rows:
            largest = max(rows, key=lambda row: row["missing"])
            findings.append(
                f"{largest['filename']} has {largest['missing']:,} missing field values."
            )
            actions.append(
                "Check whether missing fields affect the measures used in the corresponding dashboard."
            )
        chart_label = "Stored rows by source table"
        points = [{"label": row["filename"], "value": row["rows"]} for row in rows]
        limits[0] = (
            "Quality counts cover the entire imported source. Date and commerce filters are outside the import profile."
        )
    if not rows:
        findings.append("No report detail matched this selection.")
    if len(rows) > MAX_ROWS:
        limits.append(
            f"Detail is capped at {MAX_ROWS:,} rows. Narrow the date range to export more specific results."
        )
    return rows[:MAX_ROWS], findings, actions, limits, chart_label, points


def build(connection, config: ReportConfig, user: User) -> Report:
    entry, period, selected = validate_scope(connection, config, user)
    source = describe(connection, entry, include_snapshot=True)
    if config.report_type == "quality":
        period = source["coverage"]
    rows, findings, actions, limitations, chart_label, points = analyze(
        connection, config, source, period
    )
    scope = {key: source[key] for key in ("id", "name", "currency", "source", "provenance")}
    scope["period"] = period
    scope["filters"] = config.filters.model_dump(
        exclude={"dataset", "start", "end"}, exclude_none=True
    )
    if config.report_type == "quality":
        scope["filters"] = {}
    labels = REPORTS[config.report_type][1]
    chart = None
    if points and config.chart != "none":
        if len(points) > 180:
            # A chart with a yearly or multi-year daily scope displays its most recent observed points.
            points = points[-180:]
            limitations.append(
                "The chart displays the last 180 points. The detail table follows the selected dates."
            )
        chart = {"type": config.chart, "label": chart_label, "points": points}
    return Report(
        config.title,
        scope,
        [labels[key] for key in selected],
        [[row.get(key) for key in selected] for row in rows],
        findings,
        actions,
        limitations,
        chart,
    )
