-- Scope orders, then aggregate matching line items before joining order-level metrics.
WITH periods AS (
    SELECT 'current' AS period, CAST(:start AS date) AS starts, CAST(:end AS date) AS ends,
           0 AS shift_days
    UNION ALL
    SELECT 'previous', CAST(:previous_start AS date), CAST(:previous_end AS date),
           CAST(:start AS date) - CAST(:previous_start AS date)
    WHERE CAST(:previous_start AS date) IS NOT NULL
),
candidate AS MATERIALIZED (
    SELECT p.period, o.order_id, o.order_status, o.order_purchase_timestamp AS purchased,
           o.order_delivered_customer_date AS delivered,
           o.order_estimated_delivery_date AS promised, c.customer_unique_id, c.customer_state,
           c.customer_city,
           o.marketing_channel,
           date_trunc(:bucket, o.order_purchase_timestamp + p.shift_days * interval '1 day')::date
               AS bucket_start
    FROM periods p
    JOIN orders o ON o.order_purchase_timestamp >= p.starts
                 AND o.order_purchase_timestamp < p.ends + 1
    JOIN customers c USING (customer_id)
    WHERE (CAST(:status AS text) IS NULL OR o.order_status = :status)
      AND (CAST(:state AS text) IS NULL OR c.customer_state = CAST(:state AS char(2)))
      AND (CAST(:payment AS text) IS NULL OR EXISTS (
          SELECT 1 FROM order_payments pay
          WHERE pay.order_id = o.order_id AND pay.payment_type = :payment
      ))
),
lines AS MATERIALIZED (
    SELECT o.period, o.order_id, o.order_status, i.product_id, i.price, i.quantity, i.order_item_id,
           i.seller_id,
           COALESCE(p.product_category_name, '__uncategorized__') AS category
    FROM candidate o
    JOIN order_items i USING (order_id)
    JOIN products p USING (product_id)
    WHERE (CAST(:seller AS text) IS NULL OR i.seller_id = :seller)
      AND (CAST(:product AS text) IS NULL OR i.product_id = :product)
      AND (CAST(:category AS text) IS NULL
           OR COALESCE(p.product_category_name, '__uncategorized__') = :category)
),
order_sales AS (
    SELECT period, order_id, sum(price) AS sales, sum(quantity) AS units
    FROM lines GROUP BY period, order_id
),
review_by_order AS (
    SELECT r.order_id, avg(r.review_score) AS score
    FROM order_reviews r JOIN candidate o USING (order_id)
    GROUP BY r.order_id
),
scoped AS MATERIALIZED (
    SELECT o.*, CASE WHEN o.order_status = 'delivered' THEN s.sales END AS sales,
           CASE WHEN o.order_status = 'delivered' THEN s.units END AS units, r.score,
           CASE WHEN o.order_status = 'delivered' AND o.delivered >= o.purchased
                THEN CAST(o.delivered AS date) <= CAST(o.promised AS date) END AS on_time
    FROM candidate o
    LEFT JOIN order_sales s USING (period, order_id)
    LEFT JOIN review_by_order r USING (order_id)
    WHERE (:seller IS NULL AND :category IS NULL AND :product IS NULL) OR s.order_id IS NOT NULL
)
