# CommerceIQ Global sources

The **Dataset** dropdown stays visible in the top navigation, including when the sidebar is collapsed. Olist Historical and Modern E-Commerce use the original transaction and customer workspaces. Analytics Engineering opens International Sales with its own purchase dates and country filter. UNCTAD Market Intelligence opens annual Global Intelligence with reporting-year and economy filters. Customer analytics are disabled for UNCTAD's aggregate observations. Switching clears the outgoing source's filters. [File-by-file dataset integration audit](DATASET_INTEGRATION_AUDIT.md)

## UNCTAD global market audit

- `US_ECommerceTotal.csv` has 88,193 dimension rows, and `US_ECommerceInternational.csv` has 14,533. Both files use annual year, reporter, market or partner, enterprise size, sale, and industry keys. All 102,726 rows are stored, including source footnotes and missing-value flags. Blank observations load as SQL null. Reported zeros stay numeric.
- The comparison selects `All enterprises`, total sales and turnover, and `Total (all available)` industries. The active measures are total, domestic, and international e-commerce sales, in current USD millions or as a share of turnover. The comparable slice has 800 reported numeric observations across 47 individually mapped economies between 2012 and 2024. The 2024 total-sales USD measure has 38 mapped reporting economies. The EU aggregate stays in storage and is excluded from country rankings and the map.
- The international file contains extra bilateral and partner dimensions. The current map uses the comparable analytical series from the total file, avoiding duplicate observations that appear in both exports. Domestic and international amounts remain separate published measures. Year-over-year growth requires consecutive observations with a positive baseline, and comparisons retain gaps for unpublished years. [UNCTAD Data Centre](https://unctadstat.unctad.org/datacentre/dataviewer/US.ECommerceTotal)
- World boundaries use Natural Earth 5.1.2, primarily at 1:110m and with selected small-economy features from 1:50m for Hong Kong, Malta, and Singapore. Geometry uses ISO numeric identifiers for the join and carries ISO alpha-3 in economy rankings. This map shows reported coverage for the selected indicator and year. [Natural Earth boundaries](https://www.naturalearthdata.com/downloads/110m-cultural-vectors/) · [Natural Earth terms](https://www.naturalearthdata.com/about/terms-of-use/)

## Analytics Engineering transaction audit

- The extracted v1.0.1 files contain 20,000 customers, 1,200 products, 100,000 orders, 237,537 order lines, 105,388 payment attempts, and 7,910 refund events. Order dates run from 1 January 2023 through 31 December 2025. All order and monetary fields are USD. Customer countries are Australia, Canada, Germany, the United Kingdom, and the United States. [Analytics Engineering source and license](https://www.analyticsengineering.com/datasets/ecommerce-sales)
- Primary and foreign keys preserve native order, item, payment, and refund relationships. Refunds link to the same order as their payment. The importer validates quantity × unit price − discount against each line, verifies order subtotals, and checks that refunds link to successful payments and stay within the recorded amount. The dataset manager shows file checksums, validated column types, and missing-value counts.
- Merchandise sales sum non-cancelled line totals after discounts. Standard product costs use the recorded product catalog unit cost × quantity. Gross merchandise profit subtracts standard costs from merchandise sales, and margin divides that profit by merchandise sales. The model has no recorded restocking or item-level refund allocation, so the margin represents merchandise before refunds. Cash after refunds subtracts recorded refunds from successful payment receipts and remains a separate measure. Taxes and shipping are itemized separately from merchandise. Date filters scope by the UTC purchase date of each order.
- Source facts include recorded order and payment statuses, and country comes from the customer record. Fulfillment details and seller performance are unavailable for this source. Core Analytics Engineering views present the native financial semantics and use the existing reporting templates for the original transaction sources.

## Import or verify a snapshot

Use the running PostgreSQL container. From the project root in Windows PowerShell, apply the additive migration and run the importers.

```powershell
Set-Location 'E:\data\new_projects\CommerceIQ\backend'
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe -m app.datasets.global_load unctad
..\.venv\Scripts\python.exe -m app.datasets.global_load analytics-engineering
```

Rerunning an identical import returns without changing the database. Restart the API after updating CommerceIQ. Use the regular npm development server for the frontend. [Local startup instructions](../README.md#start-on-windows-powershell)
