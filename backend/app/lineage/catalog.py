"""Combine registered analytical dependencies with an authorized import manifest."""

from fastapi import HTTPException

from app.datasets.global_load import NATIVE
from app.datasets.global_sources import GLOBAL_SOURCES, global_source
from app.datasets.registry import authorized_dataset, describe
from app.ingestion.spec import SOURCES
from app.lineage.metrics import metrics

BUILTIN_FILES = {
    "olist": {source.table: source.filename for source in SOURCES},
    "analytics-engineering": {key: f"{key}.csv" for key in NATIVE},
    "unctad": {"total": "US_ECommerceTotal.csv", "international": "US_ECommerceInternational.csv"},
}
CUSTOM_COLUMNS = {
    "order_id": (
        "orders.order_id",
        "order_items.order_id",
        "order_payments.order_id",
        "order_reviews.order_id",
        "order_refunds.order_id",
    ),
    "customer_id": ("customers.customer_unique_id", "customers.customer_id", "orders.customer_id"),
    "state": ("customers.customer_state", "customers.customer_id", "orders.customer_id"),
    "purchased_at": ("orders.order_purchase_timestamp",),
    "status": ("orders.order_status",),
    "delivered_at": ("orders.order_delivered_customer_date",),
    "promised_at": ("orders.order_estimated_delivery_date",),
    "marketing_channel": ("orders.marketing_channel",),
    "product_id": ("products.product_id", "order_items.product_id"),
    "category": (
        "products.product_category_name",
        "categories.product_category_name",
        "categories.product_category_name_english",
    ),
    "seller": ("sellers.seller_id", "order_items.seller_id"),
    "unit_price": ("order_items.price",),
    "quantity": (
        "order_items.quantity",
        "order_items.price",
        "order_items.cost_value",
        "order_items.discount_value",
    ),
    "cost": ("order_items.cost_value",),
    "discount": ("order_items.discount_value",),
    "freight": ("order_items.freight_value",),
    "refund": ("order_refunds.amount",),
    "refunded_at": ("order_refunds.refunded_at",),
    "payment_method": ("order_payments.payment_type",),
    "payment_total": ("order_payments.payment_value",),
    "review_score": ("order_reviews.review_score",),
}

INGEST = {
    "historical": (
        "Check headers, typed values, source-row counts, unique keys and foreign-key matches.",
        "Normalize typed columns and copy source records transactionally. Review and geolocation records receive generated row keys.",
        "ingestion/profile.py · profile / ingestion/load.py · import_olist",
    ),
    "synthetic": (
        "Preserve the generated schema, row counts, and digests. PostgreSQL checks keys and relationships during COPY.",
        "Generate rows with a configured random seed and publish the normalized tables in one transaction.",
        "datasets/simulate.py · generate / datasets/load.py · publish",
    ),
    "custom": (
        "Check the selected sheet, mapped fields, required values, data types and consistency of repeated order IDs.",
        "Normalize the flat order-line input. Assign stable pseudonymous keys, expand order lines into tables, and copy in one transaction.",
        "datasets/uploads.py · process_upload / datasets/load.py · publish",
    ),
    "market": (
        "Verify the expected header, typed fields, required values, row counts and SHA-256 source digests.",
        "Map official labels to PostgreSQL names. Keep the source series, published notes, and blank values separately.",
        "datasets/global_load.py · load_snapshot / load_csv",
    ),
    "international": (
        "Check the headers, monetary and date types, unique keys, and relationships to orders, payments and products.",
        "Keep native international transaction grain and apply the dataset-specific PostgreSQL constraints during COPY.",
        "datasets/global_load.py · load_snapshot / load_csv",
    ),
}


class Graph:
    def __init__(self):
        self.nodes = {}
        self.edges = []

    def node(self, key, kind, label, description, **details):
        self.nodes[key] = {
            "id": key,
            "kind": kind,
            "label": label,
            "description": description,
            **details,
        }
        return key

    def link(self, source, target, relation):
        if source not in self.nodes or target not in self.nodes:
            raise ValueError(f"Lineage edge refers to an unknown node: {source}, {target}")
        self.edges.append({"source": source, "target": target, "relation": relation})


def authorized_source(connection, user, dataset):
    if dataset in GLOBAL_SOURCES:
        return global_source(connection, dataset, snapshot=True)
    return describe(
        connection, authorized_dataset(connection, dataset, user), include_snapshot=True
    )


def storage_name(kind, key):
    if kind == "market":
        return f"market:{key}", f"market_observations · {key} series"
    if kind == "international":
        return f"ae_{key}", f"ae_{key}"
    return key, key


def import_steps(graph, anchor, key, label, rule, transform, evidence):
    validation = graph.node(
        f"validation:{key}", "validation", f"Validate {label}", rule, evidence=evidence
    )
    etl = graph.node(f"transform:{key}", "transform", f"Load {label}", transform, evidence=evidence)
    graph.link(anchor, validation, "validated by")
    graph.link(validation, etl, "prepares")
    return etl


def storage(graph, etl, key, label, file):
    table = graph.node(
        f"table:{key}",
        "table",
        label,
        "Normalized PostgreSQL storage.",
        rows=file["rows"],
        keys=file.get("key", []),
        relationships=file.get("relationships", []),
    )
    graph.link(etl, table, "writes")
    blank = 0
    for field in file.get("columns", []):
        blank += field["missing"]
        column = graph.node(
            f"column:{key}.{field['name']}",
            "column",
            field["name"],
            f"Column in {label}.",
            data_type=field["type"],
            missing=field["missing"],
            nullable=field["nullable"],
            field=f"{label}.{field['name']}",
        )
        graph.link(table, column, "contains")
    graph.nodes[table]["missing"] = blank
    return table


def add_sources(graph, source):
    kind = source["kind"]
    root = graph.node("dataset", "dataset", source["name"], source["source"])
    profile = source["snapshot"]["profile"]
    rule, transform, evidence = INGEST[kind]
    if kind == "custom":
        meta = source["metadata"]
        anchor = graph.node(
            "file:upload",
            "file",
            meta["filename"],
            "Original uploaded file. The mapping and normalized records are retained.",
            rows=meta.get("source_rows"),
            checksum=meta.get("file_sha256"),
            worksheet=meta.get("worksheet"),
        )
        graph.link(root, anchor, "contains")
        etl = import_steps(graph, anchor, "upload", "mapped order lines", rule, transform, evidence)
        for key, file in profile["files"].items():
            storage(graph, etl, key, key, file)
        for field, header in meta.get("mapping", {}).items():
            column = graph.node(
                f"source:upload.{field}", "source", header, f"Original header mapped to {field}."
            )
            graph.link(anchor, column, "contains")
            for target in CUSTOM_COLUMNS.get(field, ()):
                if f"column:{target}" in graph.nodes:
                    graph.link(column, f"column:{target}", "maps to")
        return

    for key, file in profile["files"].items():
        table_key, label = storage_name(kind, key)
        if kind == "synthetic":
            etl = import_steps(graph, root, key, label, rule, transform, evidence)
        else:
            anchor = graph.node(
                f"file:{key}",
                "file",
                file["filename"],
                "CSV recorded in the import manifest.",
                rows=file["rows"],
                checksum=file["sha256"],
                missing=sum(column["missing"] for column in file.get("columns", [])),
                preview=key
                if BUILTIN_FILES.get(source["id"], {}).get(key) == file["filename"]
                else None,
            )
            graph.link(root, anchor, "contains")
            etl = import_steps(graph, anchor, key, label, rule, transform, evidence)
        table = storage(graph, etl, table_key, label, file)
        if kind != "synthetic":
            for field in file.get("columns", []):
                column = graph.node(
                    f"source:{key}.{field['name']}",
                    "source",
                    field["source"],
                    f"Original header in {file['filename']}.",
                    data_type=field["type"],
                    missing=field["missing"],
                )
                graph.link(anchor, column, "contains")
                graph.link(column, f"column:{table_key}.{field['name']}", "maps to")
        if kind == "market":
            column = graph.node(
                f"column:{table_key}.series",
                "column",
                "series",
                "Series identifier assigned by the importer.",
                field=f"{label}.series",
            )
            graph.link(table, column, "contains")


def add_first_purchases(graph):
    first = graph.node(
        "transform:first-purchase",
        "transform",
        "Find first purchase",
        "Group delivered orders by permanent customer ID and take the minimum purchase timestamp.",
        evidence="datasets/registry.py · FIRST_PURCHASE_SQL",
        formula="MIN(orders.order_purchase_timestamp) WHERE order_status = 'delivered'",
    )
    for name in (
        "orders.order_purchase_timestamp",
        "orders.order_status",
        "orders.customer_id",
        "customers.customer_id",
        "customers.customer_unique_id",
    ):
        graph.link(f"column:{name}", first, "feeds")
    table = graph.node(
        "table:customer_first_purchases",
        "table",
        "customer_first_purchases",
        "Materialized view refreshed by the import transaction.",
        keys=["customer_unique_id"],
    )
    column = graph.node(
        "column:customer_first_purchases.first_purchase",
        "column",
        "first_purchase",
        "First observed delivered purchase for a permanent customer ID.",
        field="customer_first_purchases.first_purchase",
    )
    graph.link(first, table, "refreshes")
    graph.link(table, column, "contains")


def add_metrics(graph, source):
    ids = []
    for item in metrics(source):
        inputs = [f"column:{name}" for name in item.inputs if f"column:{name}" in graph.nodes]
        required = [
            name
            for name in item.inputs
            if name not in ("order_payments.order_id", "order_payments.payment_type")
        ]
        if not all(f"column:{name}" in graph.nodes for name in required):
            continue
        calculation = graph.node(
            f"calculation:{item.id}",
            "calculation",
            item.label + " calculation",
            item.formula,
            sql=item.sql,
            formula=item.formula,
            limitation=item.limitation,
            filters=item.filters,
        )
        service = graph.node(
            f"service:{item.id}",
            "service",
            item.service.split(" · ")[0].split("/")[-1],
            "Application service for this registered analytical result.",
            evidence=item.service,
        )
        endpoint = graph.node(
            f"api:{item.id}",
            "api",
            item.endpoint,
            "Returns the analytical result for the selected scope.",
        )
        metric = graph.node(
            f"metric:{item.id}",
            "metric",
            item.label,
            item.formula,
            formula=item.formula,
            filters=item.filters,
            limitation=item.limitation,
            evidence=item.service,
            endpoint=item.endpoint,
            related=item.display,
            route=item.route,
            inputs=[graph.nodes[key]["field"] for key in inputs],
        )
        display = graph.node(
            f"chart:{item.id}",
            "chart",
            item.display,
            "Application view consuming this result.",
            route=item.route,
        )
        for column in inputs:
            graph.link(column, calculation, "feeds")
        for start, end, relation in (
            (calculation, service, "evaluated by"),
            (service, endpoint, "served by"),
            (endpoint, metric, "feeds"),
            (metric, display, "shown in"),
        ):
            graph.link(start, end, relation)
        if item.report:
            label, evidence, route = item.report
            report = graph.node(
                f"report:{item.id}",
                "report",
                label,
                "Report path reuses the analytical service.",
                evidence=evidence,
                endpoint=route,
                route="/markets" if source["kind"] == "market" else "/reports",
            )
            graph.link(service, report, "used by")
        ids.append(metric)
    return ids


def build(source):
    graph = Graph()
    if not source["ready"] or not source["snapshot"]:
        raise HTTPException(404, "Import the selected dataset to inspect its lineage.")
    add_sources(graph, source)
    if source["kind"] in ("historical", "synthetic", "custom") and "table:orders" in graph.nodes:
        add_first_purchases(graph)
    metric_ids = add_metrics(graph, source)
    return {
        "source": {
            key: source[key]
            for key in (
                "id",
                "name",
                "kind",
                "provenance",
                "currency",
                "source",
                "coverage",
                "imported_at",
                "record_count",
            )
        },
        "fingerprint": source["snapshot"]["fingerprint"],
        "quality_notes": source["snapshot"]["profile"].get("quality_notes", {}),
        "nodes": list(graph.nodes.values()),
        "edges": graph.edges,
        "metrics": metric_ids,
    }
