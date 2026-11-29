, scores AS (
    SELECT b.*, rtrim(buyer_id) AS customer,
           least(5, 1 + floor(5 * percent_rank() OVER (ORDER BY recency DESC)))::integer AS r_score,
           least(5, 1 + floor(5 * percent_rank() OVER (ORDER BY frequency)))::integer AS f_score,
           least(5, 1 + floor(5 * percent_rank() OVER (ORDER BY monetary)))::integer AS m_score
    FROM buyer_values b
), classified AS MATERIALIZED (
    SELECT s.*,
           CASE
             WHEN recency >= 2 * :inactive_days THEN 'Inactive'
             WHEN recency >= :inactive_days THEN 'At risk'
             WHEN r_score >= 4 AND f_score >= 4 AND m_score >= 4 THEN 'Champions'
             WHEN frequency >= 3 THEN 'Loyal customers'
             WHEN frequency >= 2 AND r_score >= 3 THEN 'Potential loyalists'
             WHEN frequency = 1 AND r_score >= 4 AND acquired >= CAST(:start AS date) THEN 'New customers'
             WHEN m_score >= 4 THEN 'Promising customers'
             ELSE 'Customers needing attention'
           END AS segment,
           CASE WHEN recency >= :inactive_days THEN 'Above threshold'
                WHEN recency >= (:inactive_days + 1) / 2 THEN 'Approaching threshold'
                ELSE 'Recently active' END AS activity
    FROM scores s
), segment_summary AS (
    SELECT segment AS label, count(*) AS customers, sum(monetary) AS sales,
           round(avg(monetary), 2) AS average_spend, round(avg(recency), 2) AS average_recency,
           round(avg(frequency), 2) AS average_orders,
           round(100.0 * sum(monetary) / nullif(sum(sum(monetary)) OVER (), 0), 2) AS revenue_share
    FROM classified WHERE :view = 'segments' GROUP BY segment
), activity_summary AS (
    SELECT activity AS label, count(*) AS customers, sum(monetary) AS sales,
           round(avg(recency), 2) AS average_recency
    FROM classified WHERE :view = 'risk' GROUP BY activity
), matching AS (
    SELECT customer, first_order, last_order, recency, frequency, monetary,
           average_order, average_gap, r_score, f_score, m_score, segment, activity,
           rank() OVER (ORDER BY monetary DESC) AS value_rank
    FROM classified
), displayed AS (
    SELECT *, row_number() OVER (
        ORDER BY CASE WHEN :sort = 'frequency' THEN frequency END DESC,
                 CASE WHEN :sort = 'recency' THEN recency END DESC,
                 monetary DESC, customer
    ) AS position
    FROM matching WHERE CAST(:buyer AS text) IS NULL OR starts_with(customer, :buyer)
), scatter AS (
    SELECT recency, monetary, segment, frequency
    FROM classified WHERE :view = 'segments' ORDER BY md5(customer) LIMIT 450
)
SELECT (SELECT coalesce(jsonb_agg(d - 'position' ORDER BY position), '[]')
        FROM (SELECT to_jsonb(x) AS d, position FROM displayed x
              ORDER BY position LIMIT :page_size OFFSET :offset) page) AS rows,
       (SELECT count(*) FROM displayed) AS total,
       (SELECT coalesce(jsonb_agg(s ORDER BY customers DESC, label), '[]') FROM segment_summary s) AS segments,
       (SELECT coalesce(jsonb_agg(a ORDER BY average_recency), '[]') FROM activity_summary a) AS activity,
       (SELECT coalesce(jsonb_agg(c), '[]') FROM scatter c) AS scatter
