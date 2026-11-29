# Browser tests

Start PostgreSQL, import the original Olist snapshot, generate Modern E-Commerce, and load the supplied UNCTAD and Analytics Engineering files using the root README's source guides. The suite covers the four datasets, sign-in, sales, customer views, forecasting, reporting, and responsive layouts.

From the backend directory, start the isolated test workspace with the installed Edge browser on Windows.

```powershell
$env:COMMERCEIQ_BROWSER = 'msedge'
..\.venv\Scripts\python.exe -m tests.browser_workspace
```

The runner provisions a temporary schema and user and starts the API and frontend on random local ports. For the Playwright Chromium binary, install it with `npx playwright install chromium` from `frontend` and set `COMMERCEIQ_BROWSER=chromium` before running the suite.
