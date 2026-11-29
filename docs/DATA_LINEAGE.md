# Interactive Data Lineage

Open **Data workspace → Data lineage**. Select the dataset in the top bar. The page shows its provenance, coverage, import date, and registered dependencies.

1. Pick a metric such as **Total revenue** in the node explorer. **Upstream** traces where it comes from. **Impact** traces what uses the selected node. **Full path** shows both directions.
2. Enable **Columns** for field-level connections and **Import steps** to expand validation and ingestion. Each remaining link across a collapsed group represents a path in the registered graph.
3. Choose a source file, column, transformation, calculation, service, API, or chart to view its evidence. Metric details list available filter inputs, formulas, database fields, and query text. These filters describe the linked analytical view.
4. Use the graph controls or touch gestures for pan and zoom, the minimap for orientation, and **Fullscreen graph** to inspect a larger view. The node explorer also supports keyboard selection. Export the current graph view as PNG or the complete registered dataset graph as JSON.

## Where the metadata comes from

- **Import manifests** provide the imported filenames, fields, human-readable source headers, keys, counts, and checksums. Custom mappings come from the dataset registry. The Modern simulator has generated tables and a recorded seed.
- **Column-level registration** connects each documented input to its normalized column. Upload transformations hash IDs and convert unit prices, costs and discounts to line amounts using quantity. For Olist, first purchase is a materialized view using the earliest delivered purchase per permanent buyer.
- **Analytical registration** records the service, endpoint, downstream visualization or report, and the fields used by each metric. The SQL inspector displays the same query definition the existing service uses. Forecast lineage shows the historical SQL and names the Python fitting service.
- **Olist and compatible transactions** cover revenue, average order value, unique customers, repeat purchase rate, RFM, cohorts, and forecasts. Gross profit requires a source with recorded costs and line refunds. **Analytics Engineering** has native merchandise sales, average order value, buyer count, gross profit, and order-level refund incidence. **UNCTAD** connects the official comparable country metrics to the specific imported total-series file used by the market endpoint. The other official series remains available in the source inventory.

For example, Olist revenue is calculated from `order_items.price` after scoped line items are joined to the delivered-order population. The same service feeds the Executive report and dashboard. The permanent buyer identifier supports distinct customer counts. Selecting price shows its downstream impact on revenue and RFM, while the unique customer count has its own dependencies.

## Authorization and limitations

The FastAPI endpoints use existing session and dataset ownership rules. A CSV preview reads up to eight rows from a built-in file in a designated source folder after its checksum matches the import manifest. Olist review comment text is excluded. Uploaded CSV and Excel files retain the mapping and normalized tables. The original upload is discarded after ingestion, so there is no raw replay in lineage.

The graph is a maintained catalog of the listed analytical paths. Import metadata comes from PostgreSQL. It has no runtime tracing collector or execution log. SQL is shown for inspection and uses the same parameter placeholders as the application. Recorded blank counts come from the snapshot and reflect import time.

The graph uses the installed ECharts renderer and thumbnail controls. The app arranges nodes in dependency order. [Apache ECharts documentation](https://echarts.apache.org/en/option.html#series-graph)

[1920×1080](screenshots/lineage-1920x1080.png) · [1440×900](screenshots/lineage-1440x900.png) · [Tablet](screenshots/lineage-tablet.png) · [Mobile](screenshots/lineage-mobile.png) · [Light theme](screenshots/lineage-light.png)

## Viva concepts

- **Lineage versus provenance.** Provenance identifies the source, authenticity, and import time. Lineage follows transformations and downstream consumers.
- **Column-level impact.** Follow directed edges from an input field to see which calculations and views depend on a change.
- **Referential integrity versus lineage.** A PostgreSQL foreign key checks whether a row refers to a valid record. Lineage identifies which fields, transformations, and services produce a result.
- **Checksums.** The same bytes produce the same SHA-256 digest. A changed local file is rejected as a preview of the imported snapshot.
