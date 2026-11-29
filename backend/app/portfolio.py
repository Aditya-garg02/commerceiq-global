"""Serve the compiled portfolio SPA alongside the Render API."""

from pathlib import PurePath

from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse
from starlette.staticfiles import StaticFiles


class PortfolioFiles(StaticFiles):
    async def get_response(self, path, scope):
        request_path = scope["path"]
        if request_path == "/api" or request_path.startswith("/api/"):
            return JSONResponse({"detail": "Not Found"}, 404)
        try:
            return await super().get_response(path, scope)
        except HTTPException as exc:
            if exc.status_code != 404 or PurePath(path).suffix:
                raise
            return await super().get_response("index.html", scope)
