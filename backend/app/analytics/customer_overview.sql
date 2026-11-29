, latest_state AS (
    SELECT DISTINCT ON (buyer_id) buyer_id, state
    FROM delivered ORDER BY buyer_id, purchased DESC, order_id DESC
), regions AS (
    SELECT ls.state, count(*) AS customers, sum(b.frequency) AS orders,
           sum(b.monetary) AS sales
    FROM latest_state ls JOIN buyer_values b USING (buyer_id) GROUP BY ls.state
), acquisition_counts AS (
    SELECT date_trunc(:bucket, acquired)::date AS date, count(*) AS customers
    FROM buyer_values WHERE acquired >= CAST(:start AS date) GROUP BY 1
), acquisition AS (
    SELECT day::date AS date, coalesce(a.customers, 0) AS customers
    FROM generate_series(date_trunc(:bucket, CAST(:start AS timestamp)),
                         date_trunc(:bucket, CAST(:end AS timestamp)),
                         CAST(:bucket_step AS interval)) AS calendar(day)
    LEFT JOIN acquisition_counts a ON a.date = day::date
), gaps AS (
    SELECT width_bucket(extract(epoch FROM d.purchased - d.prior) / 86400,
                        ARRAY[1,7,14,30,60,90]::numeric[]) AS band, count(*) AS intervals
    FROM delivered d WHERE d.prior IS NOT NULL GROUP BY 1
), totals AS (
    SELECT count(*) AS customers,
           count(*) FILTER (WHERE acquired >= CAST(:start AS date)) AS first_time,
           count(*) FILTER (WHERE acquired < CAST(:start AS date)) AS returning,
           count(*) FILTER (WHERE frequency > 1) AS repeat_buyers,
           round(100.0 * count(*) FILTER (WHERE frequency > 1) / nullif(count(*), 0), 2) AS repeat_rate,
           round(avg(frequency), 2) AS average_orders, round(avg(monetary), 2) AS average_spend,
           coalesce(sum(monetary), 0) AS sales
    FROM buyer_values
)
SELECT (SELECT to_jsonb(t) FROM totals t) AS summary,
       (SELECT coalesce(jsonb_agg(r ORDER BY customers DESC, state), '[]') FROM regions r) AS regions,
       (SELECT coalesce(jsonb_agg(a ORDER BY date), '[]') FROM acquisition a) AS acquisition,
       (SELECT coalesce(jsonb_agg(g ORDER BY band), '[]') FROM gaps g) AS intervals
