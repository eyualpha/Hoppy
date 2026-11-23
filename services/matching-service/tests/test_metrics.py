"""Unit tests for Matching Service Prometheus metrics instrumentation."""

from fastapi.testclient import TestClient

from app.main import app
from app.services.metrics import normalize_route

client = TestClient(app)


def test_normalize_route() -> None:
    # Recommendations endpoints
    assert (
        normalize_route("/api/recommendations/user-100")
        == "/api/recommendations/:userId"
    )
    assert (
        normalize_route("/api/recommendations/123e4567-e89b-12d3-a456-426614174000")
        == "/api/recommendations/:userId"
    )
    assert (
        normalize_route("/api/recommendations/openapi.json")
        == "/api/recommendations/openapi.json"
    )

    # UUIDs
    assert (
        normalize_route("/api/events/c94bfa28-44d4-478e-97f3-d852069cb974/rsvp")
        == "/api/events/:id/rsvp"
    )

    # Mongo ObjectId
    assert (
        normalize_route("/api/hobbies/507f1f77bcf86cd799439011") == "/api/hobbies/:id"
    )

    # Numeric IDs
    assert normalize_route("/items/123/sub") == "/items/:id/sub"

    # Query string stripped
    assert normalize_route("/health?verbose=1") == "/health"

    # Root and trailing slashes
    assert normalize_route("/health/") == "/health"
    assert normalize_route("/") == "/"


def test_metrics_endpoint_exposition() -> None:
    # First make a request to /health so traffic is recorded
    health_res = client.get("/health")
    assert health_res.status_code == 200

    res = client.get("/metrics")
    assert res.status_code == 200
    assert "text/plain" in res.headers["content-type"]

    body = res.text
    # Breaker gauge present with initial CLOSED (0)
    assert "circuit_breaker_state" in body
    assert 'service="matching-service"' in body
    assert 'operation="main"' in body

    # RED metrics present
    assert "http_requests_total" in body
    assert "http_request_duration_seconds" in body
    assert 'route="/health"' in body
    assert 'status_code="200"' in body

    # Defined domain gauges
    assert "cached_recommendations_count" in body
    assert "domain_entities_count" in body


def test_metrics_skips_scraping_endpoint_itself() -> None:
    # Calling /metrics multiple times should not create a route="/metrics" time series
    for _ in range(3):
        client.get("/metrics")

    res = client.get("/metrics")
    body = res.text
    assert 'route="/metrics"' not in body
