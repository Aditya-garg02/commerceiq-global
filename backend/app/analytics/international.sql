WITH placed AS MATERIALIZED (
    SELECT o.*, c.country_code AS country, c.acquisition_channel, c.customer_segment
    FROM ae_orders o JOIN ae_customers c USING (customer_id)
    WHERE ordered_at >= (CAST(:start AS date)::timestamp AT TIME ZONE 'UTC')
      AND ordered_at < ((CAST(:end AS date) + 1)::timestamp AT TIME ZONE 'UTC')
      AND (CAST(:country AS text) IS NULL OR c.country_code = :country)
), order_lines AS MATERIALIZED (
    SELECT i.order_id, p.category, i.quantity, i.quantity * i.unit_price AS gross,
           i.line_total AS sales, p.unit_cost * i.quantity AS cost, i.discount_amount AS discount
    FROM placed o JOIN ae_order_items i USING (order_id) JOIN ae_products p USING (product_id)
    WHERE o.order_status <> 'cancelled'
), line_totals AS (
    SELECT order_id, sum(gross) AS gross, sum(sales) AS sales, sum(cost) AS cost,
           sum(discount) AS discounts
    FROM order_lines GROUP BY 1
), payment_totals AS (
    SELECT p.order_id, sum(p.amount) AS collected
    FROM placed o JOIN ae_payments p USING (order_id) WHERE p.payment_status = 'succeeded'
    GROUP BY 1
), refund_totals AS (
    SELECT r.order_id, sum(r.amount) AS refunds, count(*) AS refund_count
    FROM placed o JOIN ae_refunds r USING (order_id) GROUP BY 1
), ledger AS MATERIALIZED (
    SELECT o.*, l.gross, l.sales, l.cost, l.discounts, l.sales - l.cost AS gross_profit,
           p.collected, r.refunds, r.refund_count
    FROM placed o LEFT JOIN line_totals l USING (order_id)
    LEFT JOIN payment_totals p USING (order_id) LEFT JOIN refund_totals r USING (order_id)
), totals AS (
    SELECT count(*) AS orders, count(DISTINCT customer_id) AS buyers, coalesce(sum(sales),0) AS sales,
           coalesce(sum(gross),0) AS gross, coalesce(sum(cost),0) AS cost, coalesce(sum(discounts),0) AS discounts,
           coalesce(sum(refunds),0) AS refunds, coalesce(sum(refund_count),0) AS refund_count,
           coalesce(sum(collected),0) AS collected,
           coalesce(sum(collected),0)-coalesce(sum(refunds),0) AS net_receipts,
           coalesce(sum(gross_profit),0) AS gross_profit,
           round(100.0 * sum(gross_profit) / nullif(sum(sales),0),2) AS gross_margin,
           round(100.0 * count(refund_count) / nullif(count(collected), 0), 2) AS refund_rate,
           coalesce(sum(shipping_amount) FILTER (WHERE order_status <> 'cancelled'),0) AS shipping,
           coalesce(sum(tax_amount) FILTER (WHERE order_status <> 'cancelled'),0) AS tax,
           round(avg(sales), 2) AS average_order
    FROM ledger
), countries AS (
    SELECT country, coalesce(sum(sales),0) AS sales, count(*) AS orders,
           count(DISTINCT customer_id) AS buyers, coalesce(sum(refunds),0) AS refunds
    FROM ledger GROUP BY 1
), trend AS (
    SELECT date_trunc(:bucket, ordered_at AT TIME ZONE 'UTC')::date AS date,
           coalesce(sum(sales),0) AS sales, coalesce(sum(gross_profit),0) AS gross_profit,
           coalesce(sum(refunds),0) AS refunds, count(*) AS orders
    FROM ledger GROUP BY 1
), categories AS (
    SELECT category, sum(sales) AS sales, sum(cost) AS cost, sum(discount) AS discounts,
           sum(sales-cost) AS gross_profit, sum(quantity) AS units,
           round(100.0 * sum(sales-cost) / nullif(sum(sales),0), 2) AS gross_margin
    FROM order_lines GROUP BY 1
), payments AS (
    SELECT payment_method AS method, count(*) FILTER (WHERE payment_status = 'succeeded') AS succeeded,
           count(*) FILTER (WHERE payment_status = 'failed') AS failed,
           coalesce(sum(amount) FILTER (WHERE payment_status = 'succeeded'),0) AS collected
    FROM placed o JOIN ae_payments p USING (order_id) GROUP BY 1
), statuses AS (
    SELECT order_status AS status, count(*) AS orders FROM placed GROUP BY 1
)
SELECT (SELECT to_jsonb(t) FROM totals t) AS summary,
       (SELECT coalesce(jsonb_agg(c ORDER BY c.sales DESC, c.country), '[]') FROM countries c) AS countries,
       (SELECT coalesce(jsonb_agg(t ORDER BY t.date), '[]') FROM trend t) AS trend,
       (SELECT coalesce(jsonb_agg(c ORDER BY c.sales DESC, c.category), '[]') FROM categories c) AS categories,
       (SELECT coalesce(jsonb_agg(p ORDER BY p.collected DESC, p.method), '[]') FROM payments p) AS payments,
       (SELECT coalesce(jsonb_agg(s ORDER BY s.orders DESC, s.status), '[]') FROM statuses s) AS statuses
