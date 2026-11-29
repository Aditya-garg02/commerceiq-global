# Analytics methodology

The Business Assistant uses the existing source definitions. Its approved queries include monthly sales alignment, product margin, market year-over-year change, first-month cohort retention, and retrospective sales anomalies. [Assistant metric formulas and boundaries](ADVANCED_INTELLIGENCE.md#metric-definitions)

The What-If Simulator uses a deterministic unit economics model. It compares recorded transaction inputs with adjustable assumptions and computes a price and volume sensitivity grid. The statistical forecast workspace continues to fit its models against observed series. [Scenario formulas and coverage](ADVANCED_INTELLIGENCE.md#what-if-business-simulator)

Interactive Data Lineage records the source, calculation, filter inputs, API, and visualization for supported metrics. Transaction-grain revenue and official market observations have separate metric paths. [Registered data lineage](DATA_LINEAGE.md)

The gallery captures each analysis with its source label and selected dates. The source affects both the metric definition and the valid interpretation. [Screenshot gallery](SCREENSHOTS.md)

## Population and filters

The date filter uses the purchase calendar published in the Olist files. Timestamps have no recorded time-zone offset and remain local source timestamps. The selected end date is inclusive. The dashboard groups by day for up to 31 days, ISO week for 32–90 days, and calendar month for longer ranges. Head and tail buckets may be partial. Orders contribute only inside the selected interval.

Location uses the customer's order-time state. A payment filter includes orders that contain the selected payment method, including split payments. Category, seller, and product filters restrict line items on the same row and keep orders with at least one matching item. SQL uses a payment existence test and aggregates matching line items and reviews per order before joining them to the order population.

## Headline metrics

- **Product sales value** is the sum of matching line-item prices on delivered orders. It excludes freight, payment totals, and all other order statuses.
- **Orders** count distinct orders in the filtered population, including canceled and unavailable orders when the status filter is open.
- **Unique customers** count distinct `customer_unique_id` values across those orders. Monthly or weekly unique counts are non-additive.
- **Average order value** divides product sales by the number of delivered orders with matching line items. A missing denominator yields an unavailable value.
- **Units sold** count matching delivered order items.

## Secondary metrics

- **Repeat customer rate** is 100 × distinct delivered-order customers with two or more delivered orders in the selected period ÷ distinct delivered-order customers in that period.
- **Retention** is 100 × prior-period delivered buyers who also bought in the current period ÷ prior-period delivered buyers. Both populations apply the same filters. This adjacent-period measure requires a fully observed prior range and a positive prior buyer count.
- **Review score** averages review scores per order and then averages those order-level results, giving reviewed orders the same weight.
- **Cancellation rate** is 100 × orders marked `canceled` ÷ all selected orders. Orders marked `unavailable` remain a separate group.
- **Delivery duration** averages elapsed days from purchase to customer delivery for delivered orders with a recorded delivery timestamp at or after purchase.
- **On-time delivery rate** is 100 × measured orders delivered by the promised date ÷ all measured deliveries. The date comparison uses calendar days, so delivery later in the day still qualifies. Orders with missing or invalid completion timestamps are excluded from both counts.

## Customer acquisition

The materialized view stores the earliest observed delivered purchase timestamp per permanent customer ID across the entire Olist snapshot. Among buyers with a delivered order matching the filters, a first-time buyer has this earliest purchase inside the selected period or bucket. A returning buyer has an earlier observed purchase. Commerce filters restrict the selected activity, while marketplace history determines the buyer classification. A buyer can appear in multiple trend buckets. Only the first purchase observed in this dataset is known.

## Comparison and insights

The prior period has the same number of calendar days, ends the day before the selection, and must fall within source coverage. Relative change is 100 × (current − previous) ÷ previous. A zero or unavailable baseline yields an unavailable percentage. The full-data view therefore displays no prior comparison or retention.

Each prior bucket covers the same elapsed days as the matching selected bucket. For a partial first week or month, its measured date range begins on the selected start date even though its calendar bucket label can be earlier. Chart inspection shows the measured dates for both lines. Overall retention compares the two full buyer populations. Each chart retention point compares only its pair of aligned buckets, so the bucket rates cannot be added or averaged to recover the overall rate. A bucket with prior buyers and no returning buyers shows zero. A bucket with no prior buyers has no rate.

Insights use the selected SQL results. The sales change rule uses an absolute change of at least 5%, and the first-time buyer rule uses an absolute change of at least 10%. Category share, cancellations, retention, and late delivery insights use the selected totals and their denominators. Each links to the corresponding dashboard section.

CSV exports include the selected trend, all ranked categories and states, order statuses, or the top 15 products. Trend CSVs label actual bucket date ranges and include aligned prior product sales when available. Percentage columns use the 0–100 scale.
