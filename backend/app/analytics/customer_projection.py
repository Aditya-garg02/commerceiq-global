"""Backtested 90-day spending estimates for buyer groups, using chronological snapshots."""

from collections import defaultdict
from math import sqrt


def calibrate(rows: list[dict]) -> dict:
    groups = defaultdict(list)
    for row in rows:
        groups[row["label"]].append(row)
    training, validation = groups["train"], groups["validation"]
    trained = sum(row["buyers"] for row in training)
    tested = sum(row["buyers"] for row in validation)
    spenders = sum(row["spenders"] for row in validation)
    observed_repeat = round(100 * spenders / tested, 2) if tested else None
    result = {
        "validation_buyers": tested,
        "validation_spenders": spenders,
        "spending_rate": observed_repeat,
        "model_rmse": None,
        "baseline_rmse": None,
        "rows": [],
    }
    if min(trained, tested) < 1000 or spenders < 200 or spenders / tested < 0.02:
        return result | {
            "reason": "The held-out window has too little repeat spending to validate an estimate."
        }

    baseline = sum(float(row["total"]) for row in training) / trained
    means = {
        (row["frequency"], row["recency"]): (float(row["total"]) + 100 * baseline)
        / (row["buyers"] + 100)
        for row in training
        if row["buyers"] >= 200
    }

    def average(row):
        return means.get((row["frequency"], row["recency"]), baseline)

    def rmse(estimate):
        error = sum(
            float(row["total_squared"])
            - 2 * estimate(row) * float(row["total"])
            + row["buyers"] * estimate(row) ** 2
            for row in validation
        )
        return sqrt(max(error, 0) / tested)

    model_error, base_error = rmse(average), rmse(lambda _row: baseline)
    result |= {"model_rmse": round(model_error, 2), "baseline_rmse": round(base_error, 2)}
    if model_error >= 0.99 * base_error:
        return result | {
            "reason": "The group estimate did not reduce holdout RMSE by at least 1% versus the overall mean."
        }

    return result | {
        "reason": None,
        "rows": [
            {
                "frequency": row["frequency"],
                "recency": row["recency"],
                "buyers": row["buyers"],
                "estimate": round(average(row), 2),
            }
            for row in sorted(groups["current"], key=lambda row: (row["frequency"], row["recency"]))
            if (row["frequency"], row["recency"]) in means
        ],
    }
