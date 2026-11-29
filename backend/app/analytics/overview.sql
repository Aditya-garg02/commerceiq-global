buyers AS MATERIALIZED (
    SELECT period, bucket_start, customer_unique_id, count(*) AS purchases
    FROM scoped WHERE order_status = 'delivered'
    GROUP BY GROUPING SETS ((period, customer_unique_id), (period, bucket_start, customer_unique_id))
),
buyer_history AS (
    SELECT b.*, h.first_purchase,
           CASE WHEN b.period = 'current' THEN greatest(CAST(:start AS date), b.bucket_start)
                ELSE greatest(CAST(:previous_start AS date),
                     b.bucket_start - (CAST(:start AS date) - CAST(:previous_start AS date)))
           END AS buyer_window_start
    FROM buyers b JOIN customer_first_purchases h USING (customer_unique_id)
),
buyer_rollup AS (
    SELECT period, bucket_start,
           100.0 * count(*) FILTER (WHERE purchases > 1) / count(*) AS repeat_rate,
           count(*) FILTER (WHERE first_purchase >= buyer_window_start) AS new_buyers,
           count(*) FILTER (WHERE first_purchase < buyer_window_start) AS returning_buyers
    FROM buyer_history GROUP BY period, bucket_start
),
buyer_periods AS (
    SELECT bucket_start, customer_unique_id,
           bool_or(period = 'current') AS bought_current,
           bool_or(period = 'previous') AS bought_previous
    FROM buyers
    WHERE CAST(:previous_start AS date) IS NOT NULL
    GROUP BY bucket_start, customer_unique_id
),
retention AS (
    SELECT bucket_start, count(*) FILTER (WHERE bought_previous) AS prior_buyers,
           count(*) FILTER (WHERE bought_previous AND bought_current) AS retained_buyers
    FROM buyer_periods
    GROUP BY bucket_start
),
order_rollup AS (
    SELECT period, bucket_start, sum(sales) AS sales, count(*) AS orders,
           count(DISTINCT customer_unique_id) AS customers,
           round(sum(sales) / NULLIF(count(sales), 0), 2) AS aov,
           sum(units) AS units, avg(score) AS review_score,
           100.0 * count(*) FILTER (WHERE order_status = 'canceled') / count(*) AS cancellation_rate,
           avg(extract(epoch FROM delivered - purchased) / 86400)
               FILTER (WHERE order_status = 'delivered' AND delivered >= purchased) AS delivery_days,
           count(*) FILTER (WHERE on_time) AS on_time_deliveries,
           count(*) FILTER (WHERE NOT on_time) AS late_deliveries
    FROM scoped GROUP BY GROUPING SETS ((period, bucket_start), (period))
),
buckets AS (
    SELECT generate_series(
        date_trunc(:bucket, CAST(:start AS timestamp)),
        date_trunc(:bucket, CAST(:end AS timestamp)),
        CAST(:bucket_step AS interval)
    )::date AS bucket_start
),
period_buckets AS (
    SELECT period, NULL::date AS bucket_start FROM periods
    UNION ALL
    SELECT period, bucket_start FROM periods CROSS JOIN buckets
),
metrics AS (
    SELECT p.period, p.bucket_start AS date, COALESCE(o.sales, 0) AS sales,
           COALESCE(o.orders, 0) AS orders, COALESCE(o.customers, 0) AS customers,
           o.aov, COALESCE(o.units, 0) AS units, o.review_score, o.cancellation_rate, o.delivery_days,
           b.repeat_rate, COALESCE(b.new_buyers, 0) AS new_buyers,
           COALESCE(b.returning_buyers, 0) AS returning_buyers,
           COALESCE(o.on_time_deliveries, 0) AS on_time_deliveries,
           COALESCE(o.late_deliveries, 0) AS late_deliveries,
           100.0 * o.on_time_deliveries / NULLIF(o.on_time_deliveries + o.late_deliveries, 0)
               AS on_time_rate,
           CASE WHEN p.period = 'current' AND CAST(:previous_start AS date) IS NOT NULL
               THEN COALESCE(r.prior_buyers, 0) END AS prior_buyers,
           CASE WHEN p.period = 'current' AND CAST(:previous_start AS date) IS NOT NULL
               THEN COALESCE(r.retained_buyers, 0) END AS retained_buyers,
           100.0 * r.retained_buyers / NULLIF(r.prior_buyers, 0) AS retention_rate
    FROM period_buckets p
    LEFT JOIN order_rollup o ON o.period = p.period AND o.bucket_start IS NOT DISTINCT FROM p.bucket_start
    LEFT JOIN buyer_rollup b ON b.period = p.period AND b.bucket_start IS NOT DISTINCT FROM p.bucket_start
    LEFT JOIN retention r ON p.period = 'current' AND r.bucket_start IS NOT DISTINCT FROM p.bucket_start
),
current_sales AS (
    SELECT product_id, price, quantity, category FROM lines
    WHERE period = 'current' AND order_status = 'delivered'
),
category_sales AS (
    SELECT l.category AS key,
           COALESCE(c.product_category_name_english, NULLIF(l.category, '__uncategorized__'),
                    'Uncategorized') AS label,
           sum(l.price) AS sales, sum(l.quantity) AS units
    FROM current_sales l LEFT JOIN categories c ON c.product_category_name = l.category
    GROUP BY 1, 2
),
state_sales AS (
    SELECT customer_state AS state, sum(sales) AS sales, count(*) AS orders
    FROM scoped WHERE period = 'current' AND sales IS NOT NULL AND customer_state <> '--'
    GROUP BY 1
),
status_counts AS (
    SELECT order_status AS status, count(*) AS orders
    FROM scoped WHERE period = 'current' GROUP BY 1 ORDER BY orders DESC, status
),
product_sales AS (
    SELECT l.product_id AS id, l.category AS category_key,
           COALESCE(c.product_category_name_english, NULLIF(l.category, '__uncategorized__'),
                    'Uncategorized') AS category,
           sum(l.price) AS sales, sum(l.quantity) AS units
    FROM current_sales l LEFT JOIN categories c ON c.product_category_name = l.category
    GROUP BY 1, 2, 3 ORDER BY sales DESC, id LIMIT 15
)
SELECT
    (SELECT to_jsonb(m) - 'period' - 'date' FROM metrics m WHERE period = 'current' AND date IS NULL)
        AS current,
    (SELECT to_jsonb(m) - 'period' - 'date' FROM metrics m WHERE period = 'previous' AND date IS NULL)
        AS previous,
    COALESCE((SELECT jsonb_agg(to_jsonb(m) - 'period' ORDER BY date) FROM metrics m
              WHERE period = 'current' AND date IS NOT NULL), '[]'::jsonb) AS trend,
    (SELECT jsonb_agg(to_jsonb(m) - 'period' ORDER BY date) FROM metrics m
     WHERE period = 'previous' AND date IS NOT NULL) AS comparison_trend,
    COALESCE((SELECT jsonb_agg(c ORDER BY sales DESC, key) FROM category_sales c), '[]'::jsonb)
        AS categories,
    COALESCE((SELECT jsonb_agg(s ORDER BY sales DESC, state) FROM state_sales s), '[]'::jsonb) AS states,
    COALESCE((SELECT jsonb_agg(s ORDER BY orders DESC, status) FROM status_counts s), '[]'::jsonb)
        AS statuses,
    COALESCE((SELECT jsonb_agg(p ORDER BY sales DESC, id) FROM product_sales p), '[]'::jsonb)
        AS products
