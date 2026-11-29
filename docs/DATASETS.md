# CommerceIQ datasets

## Selecting a source

Use the **Dataset** dropdown in the top navigation on desktop or mobile. The selected dataset follows navigation across the pages it supports, including Dataset Manager and Data Quality. Switching clears the previous source's dates and filters. Open **Browse dataset details…** in the dropdown or the **Data source** panel to see provenance, coverage, units, record count, and import date.

- **Olist Historical** contains the original public order records. Coverage is September 2016 through October 2018 in BRL. [Olist publisher page](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)
- **Modern E-Commerce** is a simulation from January 2019 through November 2026 in BRL. The default load uses 500,000 orders and seed 20261128.
- **Custom Uploaded Dataset** uses the declared currency and records the uploader's source classification. The default classification is unverified.

Date presets end at the dataset's latest order date. Year to Date starts on January 1 of that source's latest year. Other presets are Last 7 Days, Last 30 Days, Last 90 Days, Last 12 Months, and Full History. Dates are inclusive and clipped to available coverage.

## Reproduce the simulation

Start PostgreSQL and use the backend virtual environment. Apply the migrations before publishing either source.

```powershell
Set-Location 'E:\data\new_projects\CommerceIQ'
docker compose up -d --wait db
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.lock
Set-Location backend
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe -m app.datasets.simulate --orders 500000 --seed 20261128
```

The same generator version, seed, date range, and volume produce the same table contents. The loader computes table hashes and treats an identical publish as a no-op. To keep an alternative simulation available, pass an unused ID such as `--dataset-id modern-seed-42 --seed 42`.

The simulator precomputes the unfiltered dashboard from SQL. Run `python -m app.datasets.warm --dataset modern` from the backend to precompute the full-history analytics, customer overview, and weekly and monthly cohort views. Use `--dataset olist` to warm the historical source or `--view customer-retention-month` to warm one result. The cache belongs to one dataset and checks its import fingerprint and analytics revision. Filtered requests query the selected data directly.

The generator samples a weighted calendar with growth, weekend effects, holiday seasonality, and event spikes including Black Friday. Product prices, weights, delivery delays, and repurchase gaps have skewed distributions. Repeat orders are scheduled by buyer and some buyers become inactive. Delivery and review probabilities vary with the simulated fulfillment experience. Purchases near the simulation cutoff can remain pending. Returns are linked to one delivered line, and payment splits reconcile to product charges plus freight.

Generated gross profit deducts recorded refunds and item costs from delivered product sales. Product charges already reflect discounts. Refunds follow their originating order's purchase date in this view. Item costs remain charged after a return. Freight and operating expenses are outside this calculation. These are properties of the simulation.

## Import custom transactions

In Dataset Manager open **Custom Uploaded Dataset**. Choose a UTF-8 CSV or Excel `.xlsx` file of up to 20 MiB with up to 100,000 data rows and 64 columns. Use unique headers and one row per order line. Select the worksheet if the workbook contains multiple sheets.

Map order ID, customer ID, order date, order status, product ID, and net unit price. Map quantity when available. Unmapped quantity represents one unit per source line. Use ISO 8601 text or Excel date cells. Money columns use nonnegative decimals with a dot as the decimal separator. Supported statuses are approved, canceled, created, delivered, invoiced, processing, shipped, and unavailable. Repeated order IDs must agree on order-level fields. A mapped line ID must be unique within its order.

You can also map category, two-letter state codes, seller, line freight, paired payment method and total, unit cost, unit discount, line refund, refund and delivery dates, review score, and marketing channel. Net unit price is after discounts. Refunds, when mapped, are line totals and blank entries represent zero recorded refunds. A missing optional measurement can leave a related metric unavailable. Costs must cover every selected delivered line to calculate gross profit.

Review the sample rows and mapping. **Validate mapping** checks all rows and reports errors with source row numbers. **Import dataset** revalidates and publishes the source in a single transaction, then opens its dashboard. An exact retry resolves to the same dataset ID. Only normalized mapped values and source metadata are retained.

## Analytics per source

The executive dashboard and insights use one dataset and one active scope. Analytics Workspace adds rule-based recency and frequency segments, monthly buyer cohorts, a naïve three-month sales forecast with a rolling error check, order distributions, and profit and channel analysis. Forecasts are estimates based on the last complete month and exclude partial calendar months from training. Cohort cells outside the selected observation window display as unavailable. Supplemental profit and marketing views display results when the source supplies the necessary fields.

Synthetic and custom dashboard CSVs carry dataset IDs, provenance, and currency. Their filenames also identify the data source. Historical Olist exports keep their existing column names and filenames.
