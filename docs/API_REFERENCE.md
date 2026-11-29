# API reference

## Business assistant

- `GET /api/assistant?dataset=...` returns supported questions, provider availability, and the signed-in user's history and saved questions.
- `POST /api/assistant/ask` accepts `dataset`, `question`, optional `start` and `end`, optional `previous_turn`, and `use_model`. It returns an attributed result with its saved turn ID, or a clarification and supported suggestions. A request schema rejects client-supplied SQL.
- `POST /api/assistant/saved` stores a question for the signed-in user and dataset. `DELETE /api/assistant/saved/{id}` removes a question owned by the user.
- `GET /api/assistant/history/{id}/export/csv` downloads a saved result after checking ownership and source access.

The Vite development server proxies same-origin `/api` requests to the local FastAPI process. The API uses parameterized PostgreSQL statements and exposes interactive documentation. [Local FastAPI documentation](http://127.0.0.1:8000/api/docs)

- `GET /api/health` checks the PostgreSQL connection.
- `GET /api/dataset` returns import timestamp, fingerprint, date coverage, file profiles, and quality findings. Before import, `snapshot` is null.
- `GET /api/dashboard` returns current and prior metrics, trend buckets, category and state rankings, order status counts, and the top 15 products. Metrics include first-time and returning buyers, on-time and late delivery counts, and the prior and retained buyer counts used to calculate retention. `comparison_trend` uses the same ordered bucket labels as `trend`, aligned by elapsed days. It is null when the prior window falls outside the source coverage.
- `GET /api/dashboard/filters` returns categories, customer states, statuses, and payment methods from the imported tables.
- `GET /api/dashboard/sellers?q=sao` returns up to 20 matching sellers by city prefix or ID prefix.

Dashboard parameters are `start` and `end` in ISO date format, `category` as a source category key, `state` as a two-letter code, `status`, `seller` and `product` as full identifiers, and `payment` as a source payment key. The product ranking uses `product` for drill-down. Omitted dates resolve to the imported date range. Incorrect filter formats or out-of-range dates return HTTP 422. A missing import returns HTTP 404 for the dashboard. Database failures return HTTP 503 without connection credentials.

Sign in before calling protected endpoints. This PowerShell example prompts for credentials and reuses the session cookie.

```powershell
$commerceLogin = Get-Credential -Message 'Enter your CommerceIQ email address and password'
Invoke-RestMethod 'http://127.0.0.1:8000/api/auth/login' -Method Post `
    -ContentType 'application/json' -SessionVariable commerceSession `
    -Body (@{ email = $commerceLogin.UserName; password = $commerceLogin.GetNetworkCredential().Password } | ConvertTo-Json)
Invoke-RestMethod 'http://127.0.0.1:8000/api/dashboard?start=2018-01-01&end=2018-03-31&state=SP&payment=credit_card' `
    -WebSession $commerceSession
```

## Dataset selection and imports

- `GET /api/datasets` lists sources, provenance, readiness, currency, order counts, coverage, and load timestamps.
- `GET /api/dataset?dataset=modern` includes the selected source's full import manifest. The default dataset ID is `olist`.
- Dashboard, filter options, seller search, and `GET /api/analytics/{view}` accept `dataset`. Analytics views are `segmentation`, `cohorts`, `forecasts`, `statistics`, and `economics`. Unknown dataset IDs return HTTP 404.
- `POST /api/datasets/upload/preview` accepts multipart `file` and optional `sheet` and returns source columns, sample rows, and mapping targets.
- `POST /api/datasets/upload/validate` and `POST /api/datasets/upload/commit` accept multipart `file` and `plan`. The plan is JSON with `name`, `currency`, `provenance`, optional `sheet`, and `mapping` from normalized field names to source headers. Validation reports row errors. An import with no errors returns `dataset_id`.

## Access

- `GET /api/auth/session` is public and returns the current user and whether first-run setup is available.
- `POST /api/auth/setup` takes `name`, `email`, and `password` and creates the first administrator and session. `POST /api/auth/login` takes `email` and `password`.
- `POST /api/auth/logout` revokes the current session. `POST /api/auth/users` allows an administrator to add an account with `name`, `email`, `password`, and an optional `role` of `analyst` or `admin`.
- Analytics and report routes require a session cookie. The built-in datasets are shared among signed-in users. An analyst can query only their own uploaded datasets. Administrators can access existing uploads for maintenance. Saved reports and downloads are personal.

## Sales and forecasting

- `GET /api/sales/{view}` uses the dashboard filters. Views are `revenue`, `products`, `geography`, `orders`, and `sellers`. `grain` accepts `day`, `week`, `month`, `quarter`, or `year`. Geography accepts `geography=state` or `geography=city`.
- `GET /api/forecast` uses the same filters and grain plus `horizon` from 1 to 24 and `model` from `naive`, `seasonal_naive`, `moving_average`, `exponential`, `holt_winters`, `arima`, and `sarima`. Results include the training range, predictions, validation metrics, and per-model availability.

## Reports

- `GET /api/reports/options` returns report types and their available columns. `GET /api/reports` returns the signed-in user's saved configurations and export history.
- `POST /api/reports/preview`, `POST /api/reports/saved`, and `POST /api/reports/export/{format}` take `title`, `report_type`, `filters`, and optional `columns`, `chart`, `grain`, `forecast_model`, and `horizon`. Format is `pdf`, `xlsx`, `csv`, or `png`. PNG needs a chart with data.
- `GET /api/reports/history/{id}/file` downloads an existing export for its owner. Invisible dataset IDs and exports return HTTP 404.

## Customer intelligence

- `GET /api/customer/overview` returns delivered-buyer counts, acquisition, purchase intervals, and geographic distribution. It uses the same dataset and filters as the dashboard.
- `GET /api/customer/segments`, `/api/customer/value`, and `/api/customer/risk` support `page`, a pseudonymous `buyer` ID prefix, and `sort` (`value`, `frequency`, or `recency`). `inactive_days` sets the inactivity threshold from 7 to 730 days.
- `GET /api/customer/retention` accepts `grain=month` or `grain=week` and returns acquisition cohorts and their complete observation cells.
- `GET /api/customer/projection` returns the 90-day value backtest and eligible group estimates when the evaluation passes. When a date range or source has insufficient evidence, it returns a reason and an empty `rows` array.

## Global workspaces

- `GET /api/markets` returns the UNCTAD source, mapped economy identifiers, and reported annual observations. Each observation identifies its measure, reporting year, numeric value, and any published footnote.
- `GET /api/markets/export/{format}` exports the selected market comparison as `pdf` or `xlsx`. Provide `metric`, `year`, and a comma-separated list of up to five ISO numeric `countries`. The file includes published annual values for the selected economies and measure.
- `GET /api/international` returns native Analytics Engineering sales, costs, payments, refunds, order status, and country aggregates. It accepts UTC `start` and `end` dates, a two-letter `country`, and `bucket` (`day`, `week`, `month`, `quarter`, or `year`).
- These routes require a workspace session. The original dashboard and customer endpoints continue to support transaction schemas. Global source metadata and audit records are available through `/api/dataset` and `/api/datasets`.

## What-if scenarios

- `GET /api/scenarios/baseline` takes `dataset` and optional `start`, `end`, and `category`. It returns the scoped historical unit count, merchandise sales, refund and freight observations where available, initial model inputs, and source coverage details. Non-transaction sources and invalid filters return HTTP 422.
- `POST /api/scenarios/calculate` accepts a `reference` and `assumptions`. It returns the baseline, downside, expected, and upside cases, net revenue and profit changes, estimated ROI, and the sensitivity grid. This is a stateless preview of the supplied inputs.
- `POST /api/scenarios` and `POST /api/scenarios/export/{extension}` accept `name`, the baseline filters, and `assumptions`. The server resolves the authorized dataset and recalculates from its records before saving or exporting. Extension is `csv` or `pdf`.
- `GET /api/scenarios?dataset=…` returns the latest 100 scenarios owned by the account for that dataset. `GET /api/scenarios/{id}` and `GET /api/scenarios/{id}/export/{extension}` read the immutable saved snapshot. `DELETE /api/scenarios/{id}` removes an owned entry. Unknown IDs and other users' scenarios return HTTP 404.

## Data lineage

- `GET /api/lineage?dataset=…` returns source metadata, its imported fingerprint, recorded quality notes, registered metric IDs, graph nodes, and directed relationships. SQL text is provided for inspection.
- `GET /api/lineage/preview/{file_key}?dataset=…` returns up to eight source rows from a retained, allowlisted built-in CSV. The preview returns HTTP 404 if the file or dataset is unavailable to the account and 409 if the file differs from the imported fingerprint.

The route schemas are published locally in [Swagger UI](http://127.0.0.1:8000/api/docs) and [OpenAPI JSON](http://127.0.0.1:8000/api/openapi.json). [Authentication and deployment boundaries](ARCHITECTURE.md)
