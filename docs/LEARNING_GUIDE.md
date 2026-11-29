# Learning guide

1. Run the source profiler and compare `customer_id` with `customer_unique_id`. Each order can have its own customer record, while the permanent identifier recognizes the same person across orders.
2. Open the [database design](DATABASE_DESIGN.md) and review the order, item, payment, and review relationships. Trace why an order with two items, two payments, and two reviews would produce eight rows under a direct three-way join.
3. Read `backend/app/analytics/overview.sql`. Follow the order population, selected line items, order-level aggregates, period totals, and chart buckets. Run the backend fixture test to verify the numbers.
4. Open the browser, apply a product category, and observe which dashboard sections update. Inspect the trend, download its CSV, and reconcile the sum of its sales rows with the sales KPI.
5. Select an observed range with a prior period and explain the difference between repeat purchase rate within one period and retention across periods.
