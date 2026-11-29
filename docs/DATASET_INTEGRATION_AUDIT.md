# Dataset integration audit

This audit reconciles the extracted CSV files against the active local PostgreSQL database. Counts in the file sections refer to data rows and exclude the CSV header. The two UNCTAD files share an observation table and have distinct source-series keys.

Verified Alembic revision `0006_global_sources`.

## Olist Historical

Real anonymized Brazilian marketplace transactions. Monetary fields follow the Olist BRL convention. The raw transaction CSVs have no currency column. Geography comes from Brazilian customer, seller, and postal-prefix records.

**Active snapshot:** 1,550,922 stored rows across 9 CSVs. Coverage is 2016-09-04 to 2018-10-17 purchase dates. The source files match the stored import checksums.

### `olist_customers_dataset.csv`

- **Rows and storage:** 99,441 CSV rows and 99,441 PostgreSQL rows in `customers`.
- **CSV schema:** `customer_id` (str), `customer_unique_id` (str), `customer_zip_code_prefix` (str), `customer_city` (str), `customer_state` (str).
- **Dates:** No date or reporting-year column.
- **Geography:** 27 values in `customer_state` (AC, AL, AM, AP, BA, CE, DF, ES, GO, MA, MG, MS, MT, PA, PB, PE, PI, PR, RJ, RN, RO, RR, RS, SC, SE, SP, TO).
- **Currency and units:** No monetary columns.
- **Blank cells:** None.

### `olist_geolocation_dataset.csv`

- **Rows and storage:** 1,000,163 CSV rows and 1,000,163 PostgreSQL rows in `geolocation`.
- **CSV schema:** `geolocation_zip_code_prefix` (str), `geolocation_lat` (float), `geolocation_lng` (float), `geolocation_city` (str), `geolocation_state` (str).
- **Dates:** No date or reporting-year column.
- **Geography:** 27 values in `geolocation_state` (AC, AL, AM, AP, BA, CE, DF, ES, GO, MA, MG, MS, MT, PA, PB, PE, PI, PR, RJ, RN, RO, RR, RS, SC, SE, SP, TO).
- **Currency and units:** No monetary columns.
- **Blank cells:** None.

### `olist_order_items_dataset.csv`

- **Rows and storage:** 112,650 CSV rows and 112,650 PostgreSQL rows in `order_items`.
- **CSV schema:** `order_id` (str), `order_item_id` (int), `product_id` (str), `seller_id` (str), `shipping_limit_date` (datetime), `price` (Decimal), `freight_value` (Decimal).
- **Dates:** `shipping_limit_date` 2016-09-19 to 2020-04-09.
- **Geography:** No direct geography column. Linked order facts inherit the buyer's geography, where applicable.
- **Currency and units:** BRL for monetary columns.
- **Blank cells:** None.
- **Relationship:** `order_id` → `orders.order_id`. The import recorded 0 unmatched rows.
- **Relationship:** `product_id` → `products.product_id`. The import recorded 0 unmatched rows.
- **Relationship:** `seller_id` → `sellers.seller_id`. The import recorded 0 unmatched rows.

### `olist_order_payments_dataset.csv`

- **Rows and storage:** 103,886 CSV rows and 103,886 PostgreSQL rows in `order_payments`.
- **CSV schema:** `order_id` (str), `payment_sequential` (int), `payment_type` (str), `payment_installments` (int), `payment_value` (Decimal).
- **Dates:** No date or reporting-year column.
- **Geography:** No direct geography column. Linked order facts inherit the buyer's geography, where applicable.
- **Currency and units:** BRL for monetary columns.
- **Blank cells:** None.
- **Relationship:** `order_id` → `orders.order_id`. The import recorded 0 unmatched rows.

### `olist_order_reviews_dataset.csv`

- **Rows and storage:** 99,224 CSV rows and 99,224 PostgreSQL rows in `order_reviews`.
- **CSV schema:** `review_id` (str), `order_id` (str), `review_score` (int), `review_comment_title` (str), `review_comment_message` (str), `review_creation_date` (datetime), `review_answer_timestamp` (datetime).
- **Dates:** `review_creation_date` 2016-10-02 to 2018-08-31; `review_answer_timestamp` 2016-10-07 to 2018-10-29.
- **Geography:** No direct geography column. Linked order facts inherit the buyer's geography, where applicable.
- **Currency and units:** No monetary columns.
- **Blank cells:** `review_comment_title` 87,658, `review_comment_message` 58,274.
- **Relationship:** `order_id` → `orders.order_id`. The import recorded 0 unmatched rows.

### `olist_orders_dataset.csv`

- **Rows and storage:** 99,441 CSV rows and 99,441 PostgreSQL rows in `orders`.
- **CSV schema:** `order_id` (str), `customer_id` (str), `order_status` (str), `order_purchase_timestamp` (datetime), `order_approved_at` (datetime), `order_delivered_carrier_date` (datetime), `order_delivered_customer_date` (datetime), `order_estimated_delivery_date` (datetime).
- **Dates:** `order_purchase_timestamp` 2016-09-04 to 2018-10-17; `order_approved_at` 2016-09-15 to 2018-09-03; `order_delivered_carrier_date` 2016-10-08 to 2018-09-11; `order_delivered_customer_date` 2016-10-11 to 2018-10-17; `order_estimated_delivery_date` 2016-09-30 to 2018-11-12.
- **Geography:** No direct geography column. Linked order facts inherit the buyer's geography, where applicable.
- **Currency and units:** No monetary columns.
- **Blank cells:** `order_delivered_carrier_date` 1,783, `order_delivered_customer_date` 2,965, `order_approved_at` 160.
- **Relationship:** `customer_id` → `customers.customer_id`. The import recorded 0 unmatched rows.

### `olist_products_dataset.csv`

- **Rows and storage:** 32,951 CSV rows and 32,951 PostgreSQL rows in `products`.
- **CSV schema:** `product_id` (str), `product_category_name` (str), `product_name_lenght` (int), `product_description_lenght` (int), `product_photos_qty` (int), `product_weight_g` (int), `product_length_cm` (int), `product_height_cm` (int), `product_width_cm` (int).
- **Dates:** No date or reporting-year column.
- **Geography:** No direct geography column. Linked order facts inherit the buyer's geography, where applicable.
- **Currency and units:** No monetary columns.
- **Blank cells:** `product_category_name` 610, `product_name_lenght` 610, `product_description_lenght` 610, `product_photos_qty` 610, `product_weight_g` 2, `product_length_cm` 2, `product_height_cm` 2, `product_width_cm` 2.

### `olist_sellers_dataset.csv`

- **Rows and storage:** 3,095 CSV rows and 3,095 PostgreSQL rows in `sellers`.
- **CSV schema:** `seller_id` (str), `seller_zip_code_prefix` (str), `seller_city` (str), `seller_state` (str).
- **Dates:** No date or reporting-year column.
- **Geography:** 23 values in `seller_state` (AC, AM, BA, CE, DF, ES, GO, MA, MG, MS, MT, PA, PB, PE, PI, PR, RJ, RN, RO, RS, SC, SE, SP).
- **Currency and units:** No monetary columns.
- **Blank cells:** None.

### `product_category_name_translation.csv`

- **Rows and storage:** 71 CSV rows and 71 PostgreSQL rows in `categories`.
- **CSV schema:** `product_category_name` (str), `product_category_name_english` (str).
- **Dates:** No date or reporting-year column.
- **Geography:** No direct geography column. Linked order facts inherit the buyer's geography, where applicable.
- **Currency and units:** No monetary columns.
- **Blank cells:** None.

## Analytics Engineering

Synthetic Ecommerce Sales & Returns v1.0.1. The orders currency field is USD throughout. Country coverage comes from customer country codes. Orders, line items, payments, and refunds resolve to a buyer country through the order and customer keys. Catalog products can be grouped by customer country through their purchases.

**Active snapshot:** 472,035 stored rows across 6 CSVs. Coverage is 2023-01-01 to 2025-12-31 purchase dates. The source files match the stored import checksums.

### `customers.csv`

- **Rows and storage:** 20,000 CSV rows and 20,000 PostgreSQL rows in `ae_customers`.
- **CSV schema:** `customer_id` (text), `created_at` (date), `country_code` (text), `acquisition_channel` (text), `customer_segment` (text).
- **Dates:** `created_at` 2023-01-01 to 2023-04-01.
- **Geography:** 5 values in `country_code` (AU, CA, DE, GB, US).
- **Currency and units:** No monetary columns.
- **Blank cells:** None.

### `order_items.csv`

- **Rows and storage:** 237,537 CSV rows and 237,537 PostgreSQL rows in `ae_order_items`.
- **CSV schema:** `order_item_id` (text), `order_id` (text), `product_id` (text), `quantity` (integer), `unit_price` (decimal), `discount_amount` (decimal), `line_total` (decimal).
- **Dates:** No date or reporting-year column.
- **Geography:** No direct geography column. Linked order facts inherit the buyer's geography, where applicable.
- **Currency and units:** USD for monetary columns.
- **Blank cells:** None.
- **Relationship:** `order_id` → `ae_orders.order_id`. The import recorded 0 unmatched rows.
- **Relationship:** `product_id` → `ae_products.product_id`. The import recorded 0 unmatched rows.

### `orders.csv`

- **Rows and storage:** 100,000 CSV rows and 100,000 PostgreSQL rows in `ae_orders`.
- **CSV schema:** `order_id` (text), `customer_id` (text), `ordered_at` (timestamp), `order_status` (text), `currency` (text), `subtotal` (decimal), `tax_amount` (decimal), `shipping_amount` (decimal), `order_total` (decimal).
- **Dates:** `ordered_at` 2023-01-01 to 2025-12-31.
- **Geography:** No direct geography column. Linked order facts inherit the buyer's geography, where applicable.
- **Currency and units:** USD.
- **Blank cells:** None.
- **Relationship:** `customer_id` → `ae_customers.customer_id`. The import recorded 0 unmatched rows.

### `payments.csv`

- **Rows and storage:** 105,388 CSV rows and 105,388 PostgreSQL rows in `ae_payments`.
- **CSV schema:** `payment_id` (text), `order_id` (text), `paid_at` (timestamp), `payment_method` (text), `payment_status` (text), `amount` (decimal).
- **Dates:** `paid_at` 2023-01-01 to 2025-12-31.
- **Geography:** No direct geography column. Linked order facts inherit the buyer's geography, where applicable.
- **Currency and units:** USD for monetary columns.
- **Blank cells:** None.
- **Relationship:** `order_id` → `ae_orders.order_id`. The import recorded 0 unmatched rows.

### `products.csv`

- **Rows and storage:** 1,200 CSV rows and 1,200 PostgreSQL rows in `ae_products`.
- **CSV schema:** `product_id` (text), `sku` (text), `product_name` (text), `category` (text), `unit_cost` (decimal), `list_price` (decimal).
- **Dates:** No date or reporting-year column.
- **Geography:** No direct geography column. Linked order facts inherit the buyer's geography, where applicable.
- **Currency and units:** USD for monetary columns.
- **Blank cells:** None.

### `refunds.csv`

- **Rows and storage:** 7,910 CSV rows and 7,910 PostgreSQL rows in `ae_refunds`.
- **CSV schema:** `refund_id` (text), `payment_id` (text), `order_id` (text), `refunded_at` (timestamp), `refund_reason` (text), `amount` (decimal).
- **Dates:** `refunded_at` 2023-01-05 to 2025-12-31.
- **Geography:** No direct geography column. Linked order facts inherit the buyer's geography, where applicable.
- **Currency and units:** USD for monetary columns.
- **Blank cells:** None.
- **Relationship:** `payment_id, order_id` → `ae_payments.payment_id, order_id`. The import recorded 0 unmatched rows.

**Other supplied files:** `DATA_DICTIONARY.md`, `LICENSE.txt`, `README.md`, `starter/analysis.py`, `starter/queries.sql`. These are documentation, licensing, or examples and contain no importable transaction tables. The starter examples target a SQLite distribution.

## UNCTAD Global Market Intelligence

Official annual national and economy-level statistics. Current USD millions, current national-currency millions, and percentage of turnover. The national-currency series has no per-row currency-code field. Economy is the reporting geography. Market can encode a trade partner or grouping. The map excludes aggregate groups.

**Active snapshot:** 102,726 stored rows across 2 CSVs. Coverage is 2012 to 2024 reporting years. The source files match the stored import checksums.

### `US_ECommerceInternational.csv`

- **Rows and storage:** 14,533 CSV rows and 14,533 PostgreSQL rows in `market_observations` with `series = 'international'`.
- **CSV schema:** `Year` (integer), `Economy` (text), `Economy Label` (text), `Market` (text), `Market Label` (text), `EnterpriseSize` (text), `EnterpriseSize Label` (text), `ECommerceSale` (text), `ECommerceSale Label` (text), `IsicRev4ECommActivity` (text), `IsicRev4ECommActivity Label` (text), `Millions of US$ at current prices` (decimal), `Millions of US$ at current prices Footnote` (text), `Millions of US$ at current prices Missing value` (text), `Millions of national currency at current prices` (decimal), `Millions of national currency at current prices Footnote` (text), `Millions of national currency at current prices Missing value` (text), `Percentage in total turnover` (decimal), `Percentage in total turnover Footnote` (text), `Percentage in total turnover Missing value` (text).
- **Dates:** `Year` 2012 to 2024.
- **Geography:** 38 distinct reporter codes in `Economy`, including 37 mapped country or economy codes. Aggregate or unmapped codes: `3412`.
- **Currency and units:** Current USD millions, current national-currency millions, and percentage of turnover. The national-currency series has no per-row currency-code field.
- **Blank cells:** `Millions of US$ at current prices` 4,051, `Millions of US$ at current prices Footnote` 9,080, `Millions of national currency at current prices` 4,051, `Millions of national currency at current prices Footnote` 9,080, `Percentage in total turnover Missing value` 12,903, `Millions of US$ at current prices Missing value` 10,482, `Millions of national currency at current prices Missing value` 10,482, `Percentage in total turnover` 1,630, `Percentage in total turnover Footnote` 8,796.

### `US_ECommerceTotal.csv`

- **Rows and storage:** 88,193 CSV rows and 88,193 PostgreSQL rows in `market_observations` with `series = 'total'`.
- **CSV schema:** `Year` (integer), `Economy` (text), `Economy Label` (text), `Market` (text), `Market Label` (text), `EnterpriseSize` (text), `EnterpriseSize Label` (text), `ECommerceSale` (text), `ECommerceSale Label` (text), `IsicRev4ECommActivity` (text), `IsicRev4ECommActivity Label` (text), `Millions of US$ at current prices` (decimal), `Millions of US$ at current prices Footnote` (text), `Millions of US$ at current prices Missing value` (text), `Millions of national currency at current prices` (decimal), `Millions of national currency at current prices Footnote` (text), `Millions of national currency at current prices Missing value` (text), `Percentage in total turnover` (decimal), `Percentage in total turnover Footnote` (text), `Percentage in total turnover Missing value` (text).
- **Dates:** `Year` 2012 to 2024.
- **Geography:** 50 distinct reporter codes in `Economy`, including 49 mapped country or economy codes. Aggregate or unmapped codes: `3412`.
- **Currency and units:** Current USD millions, current national-currency millions, and percentage of turnover. The national-currency series has no per-row currency-code field.
- **Blank cells:** `Millions of US$ at current prices Footnote` 66,078, `Millions of US$ at current prices Missing value` 50,999, `Millions of national currency at current prices Footnote` 66,078, `Millions of national currency at current prices Missing value` 50,999, `Percentage in total turnover` 7,723, `Percentage in total turnover Footnote` 58,964, `Millions of US$ at current prices` 37,194, `Millions of national currency at current prices` 37,194, `Percentage in total turnover Missing value` 80,470.

## Analytics reconciliation

- **Olist** returns 99,441 orders and BRL 13,221,498.11 in delivered product sales. The adapter is `app.ingestion.load` and analytics use `/api/dashboard`.
- **Analytics Engineering** returns 100,000 orders, USD 58,719,861.14 in merchandise sales, and USD 3,387,902.65 in recorded refunds. The adapter is `app.datasets.global_load analytics-engineering` and analytics use `/api/international`.
- **UNCTAD** returns 800 reported observations across 47 individually mapped economies for the comparable measures. Available reporting years in that view: 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024. The adapter is `app.datasets.global_load unctad` and analytics use `/api/markets`.
- **Previously installed Modern E-Commerce** remains separate, with 500,000 orders from 2019-01-01 to 2026-11-30. The generated source is outside the three raw folders.
- The database reports 11 relevant foreign-key constraints and zero unvalidated constraints.

**Mapped UNCTAD reporting economies:** Australia (AUS), Austria (AUT), Belgium (BEL), Bosnia and Herzegovina (BIH), Bulgaria (BGR), Canada (CAN), China (CHN), China, Hong Kong SAR (HKG), Colombia (COL), Croatia (HRV), Cyprus (CYP), Czechia (CZE), Denmark (DNK), Estonia (EST), Finland (FIN), France (FRA), Germany (DEU), Greece (GRC), Hungary (HUN), Iceland (ISL), Indonesia (IDN), Ireland (IRL), Italy (ITA), Latvia (LVA), Lithuania (LTU), Luxembourg (LUX), Malaysia (MYS), Malta (MLT), Mexico (MEX), Montenegro (MNE), Netherlands (Kingdom of the) (NLD), North Macedonia (MKD), Norway (NOR), Philippines (PHL), Poland (POL), Portugal (PRT), Republic of Korea (KOR), Romania (ROU), Serbia (SRB), Singapore (SGP), Slovakia (SVK), Slovenia (SVN), Spain (ESP), Sweden (SWE), Thailand (THA), United Kingdom (GBR), United States of America (USA).

The active period and supported controls follow the selected source. Aggregate market data supports reporting year, measure, continent, and economy selection. Transaction-level customer workflows apply to the transaction schemas that support them.

[Global import and methodology guide](GLOBAL_DATA.md)
