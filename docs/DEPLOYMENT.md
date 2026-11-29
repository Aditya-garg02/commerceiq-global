# Local deployment

The [Windows setup](../README.md#start-on-windows-powershell) runs PostgreSQL 17 in Docker Compose and runs the API and Vite as local host processes. PostgreSQL defaults to `127.0.0.1:55432`, the API to `127.0.0.1:8000`, and the frontend to `127.0.0.1:5173`. Keep the Compose port and API database setting aligned through `POSTGRES_PORT`. If the API port changes, set `COMMERCEIQ_API_ORIGIN` before starting Vite.

Run `docker compose stop db` from the project root to stop the database while retaining the volume. The same database can be restarted with `docker compose up -d --wait db`. The first-run environment file provides the database initialization password. Keep it private. Editing that password after PostgreSQL initializes does not change the database user's existing password.

This release targets a trusted local machine with loopback-bound services. After migrating to `0005_workspace_access`, create the first administrator from the web interface. The administrator can add analyst accounts under **Settings**. Keep the app local until first-run setup is complete.

For an HTTPS deployment, set `COMMERCEIQ_COOKIE_SECURE=true` and set `COMMERCEIQ_ALLOWED_ORIGINS` to the comma-separated list of authorized browser origins, such as `https://commerce.example.com`. Route `/api` to FastAPI through the same HTTPS origin as the frontend. Public deployment also requires separate database roles, a configured reverse proxy, and backups for PostgreSQL, including accounts and report exports.
