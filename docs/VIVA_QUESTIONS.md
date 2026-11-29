# Phase 1 viva questions

## Business assistant

- **How can a natural-language question produce safe SQL?** The supported template or optional model chooses a typed plan. The server compiles its own SQL, checks its PostgreSQL syntax, binds values independently, and executes it with read-only column grants.
- **How do you prevent cross-dataset answers?** Authorization resolves the active dataset before the query starts. Each query runs in its designated schema. History, saved questions, and exports carry an account and dataset scope.
- **Why can a ranking be unavailable?** The requested measure can require missing fields or an unsupported data grain. Product gross margin, for example, requires complete cost coverage.

- **Why is the customer identity separate from the customer record?** One customer can place orders with different source customer records. The permanent ID enables customer deduplication and repeat behavior analysis.
- **Why aggregate items and reviews before joining them?** Each order can have many items, payments, and reviews. Aggregating child rows first prevents the combined join from counting the same sale multiple times.
- **Why distinguish sales, freight, payment totals, and profit?** A line price measures product sales. Freight and payment records measure different amounts. Profit requires costs.
- **Why use PostgreSQL COPY?** It streams validated records through one bulk-load protocol per file. The transaction ensures all tables and the manifest commit together.

## CommerceIQ Global

- **Why does the world map leave some countries unshaded?** The selected year and indicator can lack a published observation. Null and reported zero have different meanings. The map also filters out aggregate groups such as the European Union before assigning country geometry.
- **How do you avoid double-counting refunds when joining sales data?** Calculate merchandise, successful receipts, and refunds independently at order grain, then join each aggregate to the order once. Product profit uses recorded standard costs and revenue after discounts. Refunds stay at order grain because the source does not allocate them to product lines.
- **Why can retention be unavailable?** Its denominator requires an observed prior interval with at least one delivered buyer.
- **Why keep repeated ZIP prefixes?** Geolocation is a collection of observations. Multiple coordinates can share a ZIP prefix, so that prefix cannot serve as a unique foreign-key target.

## What-if simulator

- **When does break-even exist?** Expected net revenue per unit must exceed product and shipping costs. Divide fixed overhead plus marketing spend by that positive contribution and round up.
- **Where do demand and selling price come from?** The reference aggregates unit quantities and recorded merchandise sales in the selected source, period, and category. Scenario values apply the user's inputs and changes in the observed new and returning buyer mix.
- **Why are shipping cost and marketing spend editable assumptions?** Customer freight charges measure the amount billed. Channel attribution records where the order came from. A carrier invoice or ad spend record is needed to establish the corresponding expense.

## Data lineage

- **What does the revenue trace prove?** It identifies the registered source columns, scoped SQL, API and consumers behind the metric. The imported manifest supplies actual file metadata, while application code defines dependencies.
- **How is a CSV preview tied to PostgreSQL?** The file's current SHA-256 digest must match its stored import digest before any preview rows are returned.
- **How is private data protected?** The server authorizes the dataset before it reads mappings or builds the graph. It uses a fixed list of paths for retained built-in previews.

## Reproducibility and delivery

- **How can someone run the project without your transaction files?** Generate Modern E-Commerce with a recorded seed and run the application against the resulting PostgreSQL snapshot.
- **How does CI verify the browser without private data?** The runner publishes a small generated dataset to a temporary schema, signs in with a temporary account, and verifies a data-backed dashboard and lineage view.
- **How do you keep public code and private data separate?** The repository contains ingestion code, migrations and documentation. Credentials, source files, uploads, backups and generated records live in ignored local paths.
