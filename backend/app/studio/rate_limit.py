from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from fastapi import Request
from fastapi.responses import JSONResponse


class SlidingWindowLimiter:
    """In-memory sliding-window rate limiter keyed by (bucket, client_ip)."""

    def __init__(self) -> None:
        self._hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(
        self, bucket: str, client_ip: str, *, limit: int, window_s: float = 60.0
    ) -> int | None:
        """Return None when allowed, or retry_after seconds (>= 1) when blocked."""
        now = time.monotonic()
        cutoff = now - window_s
        key = (bucket, client_ip or "local")
        with self._lock:
            q = self._hits[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= limit:
                retry_after = max(1, int(window_s - (now - q[0])))
                return retry_after
            q.append(now)
            return None


def rate_limit_response(retry_after: int, endpoint_label: str) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        headers={"Retry-After": str(retry_after)},
        content={
            "error": {
                "code": "rate_limited",
                "message": f"Too many {endpoint_label} requests from this address.",
                "hint": f"Wait {retry_after} seconds before trying again.",
            }
        },
    )


def resolve_bucket_limit(path: str, limits: dict[str, int]) -> tuple[str, int] | None:
    if path.startswith("/auth/"):
        return ("auth", int(limits.get("auth", 60)))
    if path.startswith("/seal/"):
        return ("seal", int(limits.get("seal", 120)))
    return None


def client_ip_from_request(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if fwd:
        return fwd
    return request.client.host if request.client else "local"
