, landmarks AS (
    SELECT label, CAST(:end AS date) - days AS as_of
    FROM (VALUES ('train', 180), ('validation', 90), ('current', 0)) v(label, days)
), buyer_windows AS (
    SELECT l.label, l.as_of, s.customer_unique_id,
           count(*) FILTER (WHERE s.purchased < l.as_of + 1 AND s.delivered < l.as_of + 1) AS prior_orders,
           max(s.purchased::date) FILTER (WHERE s.purchased < l.as_of + 1 AND s.delivered < l.as_of + 1) AS most_recent,
           coalesce(sum(s.sales) FILTER (WHERE s.purchased >= l.as_of + 1 AND s.delivered < l.as_of + 91), 0) AS next_sales
    FROM landmarks l JOIN scoped s ON s.purchased >= l.as_of - 179 AND s.purchased < l.as_of + 91
    WHERE s.period = 'current' AND s.order_status = 'delivered' AND s.delivered >= s.purchased
    GROUP BY l.label, l.as_of, s.customer_unique_id
), profiles AS (
    SELECT label, least(2, prior_orders)::integer AS frequency,
           width_bucket(as_of - most_recent, ARRAY[31,61,91]::integer[]) AS recency,
           next_sales
    FROM buyer_windows WHERE prior_orders > 0
)
SELECT label, frequency, recency, count(*) AS buyers,
       count(*) FILTER (WHERE next_sales > 0) AS spenders,
       sum(next_sales) AS total, sum(next_sales * next_sales) AS total_squared
FROM profiles GROUP BY label, frequency, recency
