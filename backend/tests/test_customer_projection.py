from app.analytics.customer_projection import calibrate


def observation(label, frequency, sales):
    return {
        "label": label,
        "frequency": frequency,
        "recency": 0,
        "buyers": 1000,
        "spenders": 1000 if sales else 0,
        "total": 1000 * sales,
        "total_squared": 1000 * sales**2,
    }


def test_future_value_requires_an_out_of_time_improvement():
    trained = [observation("train", 1, 0), observation("train", 2, 100)]
    current = [observation("current", 1, 0), observation("current", 2, 0)]
    validation = [observation("validation", 1, 0), observation("validation", 2, 100)]
    result = calibrate([*trained, *validation, *current])
    assert result["reason"] is None and result["baseline_rmse"] == 50
    assert result["model_rmse"] < 5
    assert [row["estimate"] for row in result["rows"]] == [4.55, 95.45]

    drift = [observation("validation", 1, 100), observation("validation", 2, 0)]
    rejected = calibrate([*trained, *drift, *current])
    assert not rejected["rows"] and "did not reduce holdout RMSE" in rejected["reason"]


def test_spending_predictions_are_suppressed_for_sparse_history():
    sparse = calibrate([observation("train", 1, 0), observation("validation", 1, 0)])
    assert not sparse["rows"] and "too little" in sparse["reason"]
