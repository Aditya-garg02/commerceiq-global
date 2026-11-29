, eligible AS MATERIALIZED (
    SELECT s.customer_unique_id AS buyer_id, s.order_id, s.purchased, coalesce(s.sales, 0) AS sales,
           h.first_purchase, date_trunc(:grain, h.first_purchase)::date AS cohort,
           date_trunc(:grain, s.purchased)::date AS active_bucket,
           bool_or(s.purchased = h.first_purchase) OVER (PARTITION BY s.customer_unique_id) AS enrolled,
           row_number() OVER (PARTITION BY s.customer_unique_id ORDER BY s.purchased, s.order_id) AS purchase_number
    FROM scoped s JOIN customer_first_purchases h USING (customer_unique_id)
    WHERE s.period = 'current' AND s.order_status = 'delivered'
      AND h.first_purchase >= CAST(:start AS date)
), enrolled AS MATERIALIZED (
    SELECT * FROM eligible
    WHERE enrolled
      AND cohort >= CAST(:start AS date)
      AND cohort + CAST(:step AS interval) <= CAST(:end AS date) + 1
), counts AS MATERIALIZED (
    SELECT cohort, active_bucket, count(DISTINCT buyer_id) AS buyers, sum(sales) AS revenue
    FROM enrolled GROUP BY cohort, active_bucket
), sizes AS MATERIALIZED (
    SELECT cohort, buyers AS size FROM counts WHERE active_bucket = cohort ORDER BY cohort DESC LIMIT 18
), repeat_activity AS MATERIALIZED (
    SELECT cohort, count(*) FILTER (WHERE purchase_number = 2) AS repeat_buyers,
           round(avg(extract(epoch FROM purchased - first_purchase) / 86400)
                 FILTER (WHERE purchase_number = 2), 2) AS second_purchase_days,
           sum(sales) AS sales
    FROM enrolled GROUP BY cohort
), series AS (
    SELECT s.cohort, n.age, s.size, (s.cohort + n.age * CAST(:step AS interval))::date AS active_bucket
    FROM sizes s CROSS JOIN generate_series(0, 11) AS n(age)
    WHERE s.cohort + (n.age + 1) * CAST(:step AS interval) <= CAST(:end AS date) + 1
), matrix AS (
    SELECT w.cohort, w.age, coalesce(c.buyers, 0) AS buyers,
           round(100.0 * coalesce(c.buyers, 0) / w.size, 2) AS retention,
           coalesce(c.revenue, 0) AS revenue,
           round(100.0 * coalesce(c.revenue, 0) / nullif(base.revenue, 0), 2) AS revenue_retention
    FROM series w LEFT JOIN counts c USING (cohort, active_bucket)
    LEFT JOIN counts base ON base.cohort = w.cohort AND base.active_bucket = w.cohort
), details AS (
    SELECT s.cohort, s.size, r.repeat_buyers,
           round(100.0 * r.repeat_buyers / s.size, 2) AS repeat_rate,
           r.second_purchase_days, r.sales
    FROM sizes s JOIN repeat_activity r USING (cohort)
)
SELECT (SELECT coalesce(jsonb_agg(d ORDER BY cohort DESC), '[]') FROM details d) AS cohorts,
       (SELECT coalesce(jsonb_agg(m ORDER BY cohort DESC, age), '[]') FROM matrix m) AS cells
