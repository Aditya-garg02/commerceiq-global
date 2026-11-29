# Analytics workspace

The Business Assistant's optional language model chooses an approved analytical query plan. The database computes the results, and the forecast page continues to evaluate time-series models on held-out observations. [Assistant provider configuration](ADVANCED_INTELLIGENCE.md#optional-provider-configuration)

Choose a dataset from the global selector before using any analytics page. Olist Historical contains recorded marketplace transactions from 2016–2018. Modern E-Commerce contains 500,000 simulated orders from January 2019 through November 2026. For an uploaded dataset, CommerceIQ displays the provenance declared during import. Date presets end at the selected source's latest purchase date. The data source panel shows coverage, currency, order count, and import time.

## Sales analytics

- **Revenue** shows delivered product sales by time and category, a moving average, cumulative totals, and year-over-year growth where observed periods align.
- **Products** shows delivered units and sales, each product's share, ABC class, and demand over time for a selected product.
- **Geography** shows state and city performance, order counts, delivered sales, and delivery measures. Brazil boundaries come from the official IBGE API. [IBGE geographic boundaries service](https://servicodados.ibge.gov.br/api/docs/malhas?versao=3)
- **Orders** shows status, payment methods, installments, order-value bands, and delivery-time bands.
- **Sellers** shows delivered sales and orders by seller, delivery performance, the five largest sellers' share, and the Herfindahl–Hirschman Index. Seller concentration uses the selected filters.

## Forecasts

Choose an aggregation interval, a model, and a forecast horizon of 1 to 24 periods. Training uses complete calendar periods within the selected dates. Comparison metrics use chronological, rolling one-step forecasts evaluated on common observed periods. MAPE excludes zero actuals. Models that lack enough history or fail to converge show the reason. ARIMA and seasonal ARIMA can show 80% model-based prediction intervals. Future points are estimates, and results based on Modern E-Commerce reflect simulated history.

## Customer intelligence

Use **Customer overview** for acquisition, repeat purchases, observed spending, and geographic distribution. Buyers use the source's stable customer identifier. An order counts once per buyer. The acquisition date is the first delivered purchase observed in that source, and the geography table uses each buyer's last matching order. Purchase intervals compare consecutive matching delivered orders. Repeat buyer rate divides buyers with two or more matching orders by all delivered buyers in the current selection.

**RFM segmentation** measures days since the latest matching order, the count of matching delivered orders, and their product sales. Each metric uses `min(5, 1 + floor(5 × percent_rank))`. Recency is ranked in descending order so fewer days can earn a higher score. Frequency and monetary value are ranked in ascending order. Ties share their lowest rank, so a common one-order frequency stays at score 1. Segment rules apply inactivity first at 90 and 180 days, followed by scores and order frequency. The scatter uses a deterministic sample of up to 450 buyers. **Inactivity monitoring** uses your threshold, with an approaching band starting halfway to it. The bands only reflect last observed purchases in the current selection.

**Customer value** displays observed delivered product sales, order frequency, average order value, and purchase gaps. An optional 90-day spending estimate uses up to 180 days of known delivered-order history to group buyers by recency and order frequency. Training and evaluation use consecutive, nonoverlapping 90-day outcome windows. Validation requires at least 1,000 buyers in both windows and at least 200 validation buyers with positive follow-up spending, representing at least 2% of validation buyers. The group estimator shrinks averages toward the overall training mean and presents estimates only when holdout root mean squared error improves by at least 1% over that mean. The output estimates average group spending for the next 90 days. Holdout RMSE shows forecast error observed in the test window.

**Cohort retention** supports weekly and monthly acquisition groups. Enrollment requires the buyer's first recorded delivered order to match the selection. The results include up to 18 recent cohorts and 12 complete follow-up periods. Buyer retention divides active enrolled buyers by cohort size. Revenue retention divides their product sales in a follow-up period by their product sales in the acquisition period. A complete period with no activity is zero. Partial periods and periods beyond the selected dates are unavailable. Cohort summaries include repeat purchase counts and the average days to the second matching order among repeat buyers.

## Reports

Choose an executive, sales, segmentation, cohort, forecast, or data-quality template. Pick columns, preview the report, and save its configuration to reload the same source and filters later. PDF and Excel include source context and the detail table. CSV includes source and filters. PNG downloads the chart with provenance when the report has chart data. The builder displays a notice when an export's detail is capped at 2,400 rows or its chart is capped at 180 points.

The report library lists your saved configurations and previous downloads. Existing downloads retain the data and provenance from their generation time. Running a saved configuration again queries the current snapshot. Quality reports always describe the complete imported source.

## Accounts

The first account created on a fresh workspace is the administrator. Administrators can add analysts or other administrators under **Settings**. Both roles can use built-in datasets. Uploaded datasets belong to the importing user, and administrators can access them for maintenance. Saved configurations and export history are available only to their owners.
