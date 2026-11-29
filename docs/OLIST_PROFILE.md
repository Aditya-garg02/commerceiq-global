# Olist source profile

Purchase-date coverage runs from 2016-09-04 through 2018-10-17. The nine files contain 1,550,922 source rows. The order files contain 99,441 orders, associated with 96,096 permanent customer IDs.

The validator found no unmatched rows for declared foreign keys. Optional translations and ZIP references match where available. Geo coordinates and reviews have no unique source key. Duplicate counts below record additional rows with identical values after type parsing.

## File and column inventory

### product_category_name_translation.csv

71 records and 0 duplicate rows. Source key is `product_category_name`.

- `product_category_name` is text, with 0 missing values.
- `product_category_name_english` is text, with 0 missing values.

### olist_customers_dataset.csv

99,441 records and 0 duplicate rows. Source key is `customer_id`.

- `customer_id` is text, with 0 missing values.
- `customer_unique_id` is text, with 0 missing values.
- `customer_zip_code_prefix` is text, with 0 missing values.
- `customer_city` is text, with 0 missing values.
- `customer_state` is text, with 0 missing values.

### olist_sellers_dataset.csv

3,095 records and 0 duplicate rows. Source key is `seller_id`.

- `seller_id` is text, with 0 missing values.
- `seller_zip_code_prefix` is text, with 0 missing values.
- `seller_city` is text, with 0 missing values.
- `seller_state` is text, with 0 missing values.

### olist_products_dataset.csv

32,951 records and 0 duplicate rows. Source key is `product_id`.

- `product_id` is text, with 0 missing values.
- `product_category_name` is text, with 610 missing values.
- `product_name_lenght` is an integer, with 610 missing values. Stored as `product_name_length`.
- `product_description_lenght` is an integer, with 610 missing values. Stored as `product_description_length`.
- `product_photos_qty` is an integer, with 610 missing values.
- `product_weight_g` is an integer, with 2 missing values.
- `product_length_cm` is an integer, with 2 missing values.
- `product_height_cm` is an integer, with 2 missing values.
- `product_width_cm` is an integer, with 2 missing values.

### olist_orders_dataset.csv

99,441 records and 0 duplicate rows. Source key is `order_id`.

- `order_id` is text, with 0 missing values.
- `customer_id` is text, with 0 missing values.
- `order_status` is text, with 0 missing values.
- `order_purchase_timestamp` is a timestamp, with 0 missing values.
- `order_approved_at` is a timestamp, with 160 missing values.
- `order_delivered_carrier_date` is a timestamp, with 1,783 missing values.
- `order_delivered_customer_date` is a timestamp, with 2,965 missing values.
- `order_estimated_delivery_date` is a timestamp, with 0 missing values.
- `customer_id` references `customers.customer_id` with 0 unmatched rows.

### olist_order_items_dataset.csv

112,650 records and 0 duplicate rows. Source key is `order_id` and `order_item_id`.

- `order_id` is text, with 0 missing values.
- `order_item_id` is an integer, with 0 missing values.
- `product_id` is text, with 0 missing values.
- `seller_id` is text, with 0 missing values.
- `shipping_limit_date` is a timestamp, with 0 missing values.
- `price` is a fixed-precision BRL amount, with 0 missing values.
- `freight_value` is a fixed-precision BRL amount, with 0 missing values.
- `order_id` references `orders.order_id` with 0 unmatched rows.
- `product_id` references `products.product_id` with 0 unmatched rows.
- `seller_id` references `sellers.seller_id` with 0 unmatched rows.

### olist_order_payments_dataset.csv

103,886 records and 0 duplicate rows. Source key is `order_id` and `payment_sequential`.

- `order_id` is text, with 0 missing values.
- `payment_sequential` is an integer, with 0 missing values.
- `payment_type` is text, with 0 missing values.
- `payment_installments` is an integer, with 0 missing values.
- `payment_value` is a fixed-precision BRL amount, with 0 missing values.
- `order_id` references `orders.order_id` with 0 unmatched rows.

### olist_order_reviews_dataset.csv

99,224 records and 0 duplicate rows. Source rows use generated database keys.

- `review_id` is text, with 0 missing values.
- `order_id` is text, with 0 missing values.
- `review_score` is an integer, with 0 missing values.
- `review_comment_title` is text, with 87,656 missing values.
- `review_comment_message` is text, with 58,247 missing values.
- `review_creation_date` is a timestamp, with 0 missing values.
- `review_answer_timestamp` is a timestamp, with 0 missing values.
- `order_id` references `orders.order_id` with 0 unmatched rows.

### olist_geolocation_dataset.csv

1,000,163 records and 261,831 duplicate rows. Source rows use generated database keys.

- `geolocation_zip_code_prefix` is text, with 0 missing values.
- `geolocation_lat` is a floating-point coordinate, with 0 missing values.
- `geolocation_lng` is a floating-point coordinate, with 0 missing values.
- `geolocation_city` is text, with 0 missing values.
- `geolocation_state` is text, with 0 missing values.

## Order statuses

- `delivered` has 96,478 orders.
- `shipped` has 1,107 orders.
- `canceled` has 625 orders.
- `unavailable` has 609 orders.
- `invoiced` has 314 orders.
- `processing` has 301 orders.
- `created` has 5 orders.
- `approved` has 2 orders.

## Source exceptions

- 8 delivered orders have no delivery completion timestamp.
- 2 distinct non-null category labels lack an English translation.
- 157 distinct customer ZIP prefixes and 7 seller ZIP prefixes lack geolocation observations.
- The review file contains 814 more rows than distinct review IDs and 551 more rows than distinct reviewed orders. All review rows are stored.
- Repeated ZIP observations and duplicate geolocation rows are retained. Order and revenue analytics do not join to this raw geography table.

[Source dataset published by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)
