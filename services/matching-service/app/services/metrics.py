"""Prometheus metrics instrumentation and route normalization for Matching Service."""

import re
import time
from typing import Any, Callable

from fastapi import Request, Response
from prometheus_client import (
    CONTENT_TYPE_LATEST,
    Counter,
    Gauge,
    Histogram,
    generate_latest,
)
from starlette.middleware.base import BaseHTTPMiddleware

# ── RED Metrics ──

http_requests_total = Counter(
    "http_requests_total",
    "Total number of HTTP requests processed",
    ["service", "method", "route", "status_code"],
)

http_request_duration_seconds = Histogram(
    "http_request_duration_seconds",
    "Duration of HTTP requests in seconds",
    ["service", "method", "route", "status_code"],
    buckets=[0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
)

http_request_errors_total = Counter(
    "http_request_errors_total",
    "Total number of HTTP request errors processed",
    ["service", "method", "route", "status_code", "error_type"],
)

# ── Circuit Breaker Gauge (Initial CLOSED state = 0) ──

circuit_breaker_state = Gauge(
    "circuit_breaker_state",
    "State of the circuit breaker: 0=CLOSED, 1=HALF_OPEN, 2=OPEN",
    ["service", "operation"],
)
circuit_breaker_state.labels(service="matching-service", operation="main").set(0)

# ── Defined Domain Observability Gauges ──

cached_recommendations_count = Gauge(
    "cached_recommendations_count",
    "Total number of cached recommendations in Redis",
    ["service"],
)
cached_recommendations_count.labels(service="matching-service").set(0)

domain_entities_count = Gauge(
    "domain_entities_count",
    "Count of managed domain entities by entity type",
    ["service", "entity_type"],
)
domain_entities_count.labels(
    service="matching-service", entity_type="cached_profiles"
).set(0)


def normalize_route(path: str) -> str:
    """Normalize route path to prevent high-cardinality timeseries in Prometheus."""
    # Strip query string
    path = path.split("?")[0]

    # Specific API routes
    if path == "/api/recommendations/openapi.json":
        return path

    if path.startswith("/api/recommendations/"):
        return "/api/recommendations/:userId"

    # Replace standard UUIDs (8-4-4-4-12 hex)
    path = re.sub(
        r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
        ":id",
        path,
        flags=re.IGNORECASE,
    )

    # Replace MongoDB ObjectIds (24 hex characters)
    path = re.sub(r"\b[0-9a-f]{24}\b", ":id", path, flags=re.IGNORECASE)

    # Replace numeric route segments
    path = re.sub(r"/(\d+)(?=/|$)", "/:id", path)

    # Replace multiple slashes
    path = re.sub(r"/+", "/", path)

    # Remove trailing slash
    if len(path) > 1 and path.endswith("/"):
        path = path[:-1]

    return path or "/"


class PrometheusMetricsMiddleware(BaseHTTPMiddleware):
    """Starlette middleware to capture Prometheus RED metrics per request."""

    def __init__(self, app: Any, service_name: str = "matching-service") -> None:
        super().__init__(app)
        self.service_name = service_name
        circuit_breaker_state.labels(service=self.service_name, operation="main").set(0)

    async def dispatch(
        self, request: Request, call_next: Callable[..., Any]
    ) -> Response:
        # Avoid recording metrics for /metrics scraper endpoint
        if request.url.path == "/metrics":
            return await call_next(request)

        start_time = time.perf_counter()
        response: Response = await call_next(request)
        duration = time.perf_counter() - start_time

        route = normalize_route(request.url.path)
        status_code = str(response.status_code)

        http_requests_total.labels(
            service=self.service_name,
            method=request.method,
            route=route,
            status_code=status_code,
        ).inc()

        http_request_duration_seconds.labels(
            service=self.service_name,
            method=request.method,
            route=route,
            status_code=status_code,
        ).observe(duration)

        if response.status_code >= 400:
            error_type = "5xx" if response.status_code >= 500 else "4xx"
            http_request_errors_total.labels(
                service=self.service_name,
                method=request.method,
                route=route,
                status_code=status_code,
                error_type=error_type,
            ).inc()

        return response


__all__ = [
    "http_requests_total",
    "http_request_duration_seconds",
    "http_request_errors_total",
    "circuit_breaker_state",
    "cached_recommendations_count",
    "domain_entities_count",
    "normalize_route",
    "PrometheusMetricsMiddleware",
    "generate_latest",
    "CONTENT_TYPE_LATEST",
]
