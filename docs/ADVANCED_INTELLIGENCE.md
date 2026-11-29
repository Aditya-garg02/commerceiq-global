# Advanced Intelligence implementation plan

Each phase gates the next on confirmed calculations, dataset isolation, and browser checks. The Command Center, existing datasets, and current analytical routes serve as regression baselines. Pre-upgrade Git checkpoint `1027fbc` is in `.runtime/advanced-intelligence-checkpoint-20261128-220406.git`.

1. **AI Business Assistant.** Register supported questions per source, compile typed plans to approved PostgreSQL queries, add personal history and exports, and verify the planner, restricted role, and browser flows against actual snapshots.
2. **What-If Business Simulator.** Use scoped recorded sales and costs as baselines. Add explicitly labeled assumptions, expected/best/worst cases, marginal economics, sensitivity analysis, saved scenarios, and exports. Reconcile calculation fixtures for zero or negative contribution and missing costs.
3. **Interactive Data Lineage.** Register actual source columns, ingestion transformations, tables, metric formulas, services, and routes. Show bidirectional tracing and freshness. Verify the registered graph against the schemas, SQL files, and running API.
4. **Custom Dashboard Builder.** Store owner-scoped layouts and supported widget definitions. Validate chart/metric/source combinations and global/widget filters. Exercise creation, duplication, rearrangement, resizing, export, and presentation mode on desktop and mobile.
5. **ML Explainability Center.** Inventory the implemented forecast and spending models. Expose chronological evaluation, residuals, intervals, comparison, and the explanations appropriate to each algorithm. Reconcile metrics with held-out predictions.
6. **Intelligent Alert Center.** Add dataset-specific rules, threshold and statistical checks, evidence, acknowledgement, and history. Verify historical replay and missing baselines. Ongoing monitoring requires an updating source and a working scheduler.
7. **Marketing Funnel Analytics.** Audit event and cost coverage, import validated stage events, then calculate ordered-stage conversion and supported marketing economics. Test repeated events, missing stages, and unavailable advertising spend.
8. **Integration.** Run existing and new backend and browser workflows, verify permissions and performance, capture the running pages, and update methodology and project documentation.

## Final five modules

The final-five upgrade starts from local Git checkpoint `3fce713` in `.runtime/final-five-checkpoint-20261129-111215.git`. Validate each module before beginning the next.

1. **Interactive Data Lineage.** Join authorized import manifests to a maintained graph of source mappings, storage and analytical dependencies. Inspect columns, calculations, and downstream impact. Verify registered edges against SQL and source snapshots, and test that a second analyst cannot read a private import.
2. **Custom Dashboard Builder.** Define a server-validated widget catalog over existing analytics and store private dashboards with scoped filters and versioned layouts. Build the editor, drag/resize interactions, undo/redo, templates and supported exports. Test ownership, filter inheritance and layout persistence across viewports.
3. **ML Explainability Center.** Inventory the seven implemented forecasts and reuse their shared training and evaluation code. Add a registry, aligned backtest comparisons, residual views, uncertainty, decomposition where supported, and educational explanations. Check metric denominators and document model-specific availability.
4. **Intelligent Alert Center.** Register supported metrics and compare historical periods under owner-scoped rules. Persist evidence and lifecycle state, deduplicate by rule and period, and connect alerts to current notifications. Test insufficient samples and zero variance. Label retrospective analysis and add scheduling only when an updating source and persistent scheduler are available.
5. **Marketing Funnel Analytics.** Audit all source event fields before adding a separately scoped CSV/Excel event importer. Validate identities, stage order, timestamps and windows. Compute session or buyer conversion and supported attribution. Keep any seeded demo events separate from observed data and omit spend metrics without measured costs.
6. **Final integration.** Re-run the full backend and browser regression suites, check responsive views and both themes, verify permissions and migrations, and capture actual screenshots for each module. Reconcile the deployment guide, project report, and viva notes with the results.

## AI Business Assistant

Open **Intelligence tools → AI Business Assistant**. Switch the dataset with the header selector. History and saved questions follow the account and selected dataset. Input dates are optional and default to actual source coverage. The question can specify one year or two years for a comparison. A follow-up such as “What about 2024?” can reuse a supported analysis from the selected result.

| Source | Available analyses |
| --- | --- |
| Olist and compatible transaction datasets | Regional sales, monthly sales, two-year comparison, RFM segment sales, category ranking, first-month cohort retention, and retrospective anomalies |
| Modern or compatible transactions with costs | Transaction analyses plus product-level gross margin where recorded costs cover every included line |
| Analytics Engineering | Countries, product margins, monthly sales, yearly comparison, source customer segments, categories, and historical anomalies |
| UNCTAD | Published economy sales and annual market growth |

### Query execution

Template mode runs without external services. Optional model mode sends the question, the supported intent names, and the previous approved intent to the configured provider. The provider returns a typed plan containing an intent, sort direction, and row cap. The application compiles SQL from its own catalog. History stays available after reload. **Inspect SQL** displays the query and its bound values. CSV downloads carry dataset, provenance, units, and period metadata.

- PostgreSQL 17 query syntax is parsed before execution. Guardrails require one read-only SELECT with an explicit result limit, approved relations and functions, and no writes or row locks.
- The application authorizes the dataset before selecting its schema. A read-only transaction runs under a no-login PostgreSQL role with column-level grants. The role cannot read workspace users, sign-in sessions, saved questions, or results. The transaction resets its role and settings before returning the pooled connection.
- Queries return at most 50 rows and have an 18-second statement timeout. The assistant stores the latest 100 completed turns per account and dataset and shows the latest 20. Saved questions are distinct within each account and dataset.

### Optional provider configuration

Use the variables in `.env.example` for server-side configuration. With `COMMERCEIQ_ASSISTANT_PROVIDER=ollama`, set `COMMERCEIQ_ASSISTANT_MODEL` to a local model name and use the loopback Ollama URL. With `COMMERCEIQ_ASSISTANT_PROVIDER=openai`, set a compatible Chat Completions model and the API key. OpenAI API access and billing are separate from ChatGPT plans. The checkbox in the workspace opts in per question. Leave the provider at `templates` for local deterministic operation. [OpenAI Chat API](https://developers.openai.com/api/reference/resources/chat) · [Ollama chat API](https://docs.ollama.com/api/chat)

### Metric definitions

- **Transaction sales** sum delivered Olist-shaped product-line prices and exclude freight. The Analytics Engineering source sums line totals after discounts from non-cancelled orders and reports tax, shipping, and refunds separately.
- **Product gross margin** divides product sales less recorded cost by product sales, then multiplies by 100. The calculation requires positive sales and complete cost coverage. Analytics Engineering costs use standard product unit cost × quantity.
- **Annual market growth** is `100 × (current-year value ÷ previous-year value − 1)`. The query requires a positive preceding-year baseline and both published observations.
- **Cohort retention** reuses the existing monthly acquisition cohort query. The ranking compares the percentage of enrolled buyers active during the first complete follow-up month.
- **Anomaly score** is `(this month's sales − mean of the prior six months) ÷ sample standard deviation of the prior six months`. It uses complete consecutive months and flags absolute scores of 2 or more. A zero or absent spread is unavailable. These historical flags represent deviations from that baseline.
- The optional model chooses a question type. Deterministic analytics supplies every value and definition in the result. Forecast model diagnostics have a separate workspace.

## What-If Business Simulator

Open **Intelligence tools → What-If Business Simulator**. Select a transaction dataset. Choose a reference date range and, where available, a product category. The reference panel reports recorded merchandise sales, unit count, repeat-buyer unit share, and import date. Use the sliders for quick changes and the number fields for exact values. **Compare all metrics** shows the reference and all three cases. The price and demand grid shows operating profit with the expected combination outlined.

Save a named scenario to retain its source snapshot, exact assumptions, and result. **Edit as draft** copies the saved assumptions onto a fresh reference. CSV and PDF exports include the modeled figures, source context, and sensitivity results. Saved copies are private to the signed-in user.

[Desktop screenshot](screenshots/simulator-1440x900.png) · [Mobile screenshot](screenshots/simulator-mobile.png)

### Reference data and assumptions

- Olist, Modern E-Commerce, and compatible uploads use delivered merchandise lines. Analytics Engineering includes merchandise lines from non-cancelled orders. UNCTAD annual aggregates have no transaction-level inputs for this model.
- Recorded units are the sum of item quantities. Blended list price is recorded merchandise sales plus known discounts, divided by units. When discounts are missing or incomplete, the recorded selling price supplies the reference and the reference uses a zero additional markdown. Cost requires complete line coverage.
- The reference merchandise refund rate uses line-level refunds divided by merchandise sales. Analytics Engineering has order-level payment refunds that can include tax and shipping, so its merchandise refund rate is an assumption. Carrier expense, marketing spend, and fixed overhead are assumptions across the current datasets. Customer freight charges are reported separately where available.
- A supplied cost or refund assumption fills a missing source value in the reference. Missing refund rates default to 0% for modeling. The reference and scenario share the specified shipping and overhead assumptions. The reference campaign spend is zero. When a baseline has no recorded units, selling price and demand can be supplied manually.
- The returning share is the proportion of selected units purchased after each buyer’s first qualifying order across the source. Acquisition and retention controls change the volume of their respective groups. They represent assumptions about demand and have no effect when a buyer mix is unavailable.

### Calculations

- Expected units = demand × [1 + (1 − repeat share) × new-customer demand change + repeat share × returning-customer demand change]. Downside and upside apply the selected volume range to the unrounded expected units. Volumes round to the nearest whole unit, with ties rounded up. Downside and upside describe volume. If contribution per unit is negative, higher volume reduces profit.
- Gross revenue = units × unit price. Discounted sales = gross revenue × (1 − discount rate). Net revenue = discounted sales × (1 − refund rate).
- Gross profit = net revenue − units × product cost. Gross margin = gross profit ÷ net revenue. Contribution = gross profit − units × shipping cost. Operating profit = contribution − fixed overhead − marketing spend. Product and shipping costs apply to every modeled unit, including refunded units.
- Contribution per unit = price × (1 − discount rate) × (1 − refund rate) − product cost − shipping cost. Break-even units = ceiling[(fixed overhead + marketing spend) ÷ contribution per unit] when contribution per unit is positive and known.
- Revenue and profit changes use the expected case less the modeled reference. Percentage change is available when the reference is positive. Estimated marketing ROI = (expected contribution − reference contribution − assumed marketing spend) ÷ assumed marketing spend. It requires a recorded reference volume, known contributions, and positive spend. This estimate assigns the scenario’s total incremental contribution to the spend assumption.
- Sensitivity evaluates operating profit at −20%, −10%, 0%, +10%, and +20% of the expected price and five unit volumes within the selected demand range. Price and volume vary independently. The model uses fixed unit costs and does not fit demand elasticity or predict future sales.
