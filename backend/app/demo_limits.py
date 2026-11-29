"""Work and request bounds for the single-process public portfolio backend."""

from asyncio import timeout
from time import monotonic

from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.access import session_hash
from app.database import settings

MAX_BODY = 32 * 1024
HEAVY_PATHS = {
    "/api/auth/login",
    "/api/forecast",
    "/api/assistant/ask",
    "/api/reports/preview",
    "/api/scenarios/baseline",
    "/api/scenarios",
}


class DemoTraffic:
    def __init__(self, app: ASGIApp):
        self.app = app
        self.minute = -1
        self.total = 0
        self.heavy_total = 0
        self.active = 0
        self.per_visitor: dict[str, int] = {}

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        path = scope.get("path", "")
        if (
            scope["type"] != "http"
            or not settings.commerceiq_public_demo
            or not path.startswith("/api/")
            or path == "/api/health"
        ):
            return await self.app(scope, receive, send)
        if path.startswith("/api/datasets/upload/"):
            return await JSONResponse({"detail": "Uploads are disabled on the public demo."}, 403)(
                scope, receive, send
            )

        minute = int(monotonic() // 60)
        if self.minute != minute:
            self.minute = minute
            self.total = self.heavy_total = 0
            self.per_visitor.clear()
        if self.total >= 300:
            return await busy()(scope, receive, send)
        self.total += 1
        request = Request(scope)
        if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
            body = bytearray()
            try:
                async with timeout(5):
                    while True:
                        event = await receive()
                        if event["type"] == "http.disconnect":
                            return
                        chunk = event.get("body", b"")
                        if len(body) + len(chunk) > MAX_BODY:
                            return await JSONResponse(
                                {"detail": "Requests are limited to 32 KiB on the demo."}, 413
                            )(scope, receive, send)
                        body.extend(chunk)
                        if not event.get("more_body", False):
                            break
            except TimeoutError:
                return await JSONResponse({"detail": "Request body timed out."}, 408)(
                    scope, receive, send
                )
            original_receive = receive

            async def replay():
                nonlocal body
                if body is None:
                    return await original_receive()
                message = {"type": "http.request", "body": bytes(body), "more_body": False}
                body = None
                return message

            receive = replay

        heavy = path in HEAVY_PATHS or "/export/" in path
        if not heavy:
            return await self.app(scope, receive, send)

        visitor = session_hash(request) or (request.client.host if request.client else "unknown")
        visits = self.per_visitor.get(visitor, 0)
        if visits >= 8 or self.heavy_total >= 40 or self.active >= 2:
            return await busy()(scope, receive, send)
        self.per_visitor[visitor] = visits + 1
        self.heavy_total += 1
        self.active += 1
        try:
            await self.app(scope, receive, send)
        finally:
            self.active -= 1


def busy():
    return JSONResponse(
        {"detail": "The public demo is busy. Try again in a minute."},
        status_code=429,
        headers={"Retry-After": "60"},
    )
