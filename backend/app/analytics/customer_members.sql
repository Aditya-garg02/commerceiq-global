, delivered AS MATERIALIZED (
    SELECT customer_unique_id AS buyer_id, order_id, customer_state AS state,
           purchased, coalesce(sales, 0) AS sales,
           lag(purchased) OVER (PARTITION BY customer_unique_id ORDER BY purchased, order_id) AS prior
    FROM scoped WHERE period = 'current' AND order_status = 'delivered'
), buyer_values AS MATERIALIZED (
    SELECT d.buyer_id, h.first_purchase::date AS acquired,
           min(d.purchased)::date AS first_order, max(d.purchased)::date AS last_order,
           CAST(:end AS date) - max(d.purchased)::date AS recency,
           count(*) AS frequency, sum(d.sales) AS monetary,
           round(avg(d.sales), 2) AS average_order,
           round(avg(extract(epoch FROM d.purchased - d.prior) / 86400), 2) AS average_gap
    FROM delivered d JOIN customer_first_purchases h ON h.customer_unique_id = d.buyer_id
    GROUP BY d.buyer_id, h.first_purchase
)
