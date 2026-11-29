"""Ordered source contract. ZIP prefixes and identifiers are textual by design."""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal


@dataclass(frozen=True)
class Column:
    name: str
    kind: type = str
    nullable: bool = False
    source: str | None = None


@dataclass(frozen=True)
class Source:
    table: str
    columns: tuple[Column, ...]
    key: tuple[str, ...] = ()
    references: tuple[tuple[str, str, str], ...] = ()

    @property
    def filename(self) -> str:
        if self.table == "categories":
            return "product_category_name_translation.csv"
        return f"olist_{self.table}_dataset.csv"


C = Column
SOURCES = (
    Source(
        "categories",
        (C("product_category_name"), C("product_category_name_english")),
        ("product_category_name",),
    ),
    Source(
        "customers",
        (
            C("customer_id"),
            C("customer_unique_id"),
            C("customer_zip_code_prefix"),
            C("customer_city"),
            C("customer_state"),
        ),
        ("customer_id",),
    ),
    Source(
        "sellers",
        (
            C("seller_id"),
            C("seller_zip_code_prefix"),
            C("seller_city"),
            C("seller_state"),
        ),
        ("seller_id",),
    ),
    Source(
        "products",
        (
            C("product_id"),
            C("product_category_name", nullable=True),
            C("product_name_length", int, True, "product_name_lenght"),
            C("product_description_length", int, True, "product_description_lenght"),
            C("product_photos_qty", int, True),
            C("product_weight_g", int, True),
            C("product_length_cm", int, True),
            C("product_height_cm", int, True),
            C("product_width_cm", int, True),
        ),
        ("product_id",),
    ),
    Source(
        "orders",
        (
            C("order_id"),
            C("customer_id"),
            C("order_status"),
            C("order_purchase_timestamp", datetime),
            C("order_approved_at", datetime, True),
            C("order_delivered_carrier_date", datetime, True),
            C("order_delivered_customer_date", datetime, True),
            C("order_estimated_delivery_date", datetime),
        ),
        ("order_id",),
        (("customer_id", "customers", "customer_id"),),
    ),
    Source(
        "order_items",
        (
            C("order_id"),
            C("order_item_id", int),
            C("product_id"),
            C("seller_id"),
            C("shipping_limit_date", datetime),
            C("price", Decimal),
            C("freight_value", Decimal),
        ),
        ("order_id", "order_item_id"),
        (
            ("order_id", "orders", "order_id"),
            ("product_id", "products", "product_id"),
            ("seller_id", "sellers", "seller_id"),
        ),
    ),
    Source(
        "order_payments",
        (
            C("order_id"),
            C("payment_sequential", int),
            C("payment_type"),
            C("payment_installments", int),
            C("payment_value", Decimal),
        ),
        ("order_id", "payment_sequential"),
        (("order_id", "orders", "order_id"),),
    ),
    Source(
        "order_reviews",
        (
            C("review_id"),
            C("order_id"),
            C("review_score", int),
            C("review_comment_title", nullable=True),
            C("review_comment_message", nullable=True),
            C("review_creation_date", datetime),
            C("review_answer_timestamp", datetime),
        ),
        references=(("order_id", "orders", "order_id"),),
    ),
    Source(
        "geolocation",
        (
            C("geolocation_zip_code_prefix"),
            C("geolocation_lat", float),
            C("geolocation_lng", float),
            C("geolocation_city"),
            C("geolocation_state"),
        ),
    ),
)
