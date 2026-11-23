import json
import logging
from unittest.mock import MagicMock

from fastapi.testclient import TestClient
from pika.spec import BasicProperties

from app.consumers.event_worker import EventWorker
from app.main import app
from app.services.logging_config import (
    CorrelatedJsonFormatter,
    clear_request_context,
    set_request_context,
)


def test_correlated_json_formatter_with_context() -> None:
    """Verify JSON log formatter includes standard correlation fields."""
    clear_request_context()
    set_request_context(
        correlation_id="corr-test-123",
        request_id="req-test-456",
        trace_id="0123456789abcdef0123456789abcdef",
        span_id="0123456789abcdef",
    )

    formatter = CorrelatedJsonFormatter(service_name="matching-service")
    record = logging.LogRecord(
        name="test_logger",
        level=logging.INFO,
        pathname=__file__,
        lineno=25,
        msg="Test structured log message",
        args=(),
        exc_info=None,
    )

    formatted = formatter.format(record)
    parsed = json.loads(formatted)

    assert parsed["service"] == "matching-service"
    assert parsed["level"] == "info"
    assert parsed["message"] == "Test structured log message"
    assert parsed["correlationId"] == "corr-test-123"
    assert parsed["requestId"] == "req-test-456"
    assert parsed["traceId"] == "0123456789abcdef0123456789abcdef"
    assert parsed["spanId"] == "0123456789abcdef"
    assert "timestamp" in parsed
    clear_request_context()


def test_requests_without_active_spans_retain_request_identity() -> None:
    """Requests without active spans must still have request identity in logs."""
    clear_request_context()
    set_request_context(
        correlation_id="corr-identity-only",
        request_id="req-identity-only",
    )

    formatter = CorrelatedJsonFormatter(service_name="matching-service")
    record = logging.LogRecord(
        name="test_logger",
        level=logging.WARN,
        pathname=__file__,
        lineno=50,
        msg="Warning without active span",
        args=(),
        exc_info=None,
    )

    formatted = formatter.format(record)
    parsed = json.loads(formatted)

    assert parsed["service"] == "matching-service"
    assert parsed["level"] == "warn"
    assert parsed["correlationId"] == "corr-identity-only"
    assert parsed["requestId"] == "req-identity-only"
    clear_request_context()


def test_fastapi_correlation_middleware_echoes_headers() -> None:
    """FastAPI correlation middleware propagates incoming headers to response."""
    client = TestClient(app)
    headers = {
        "x-correlation-id": "client-corr-abc",
        "x-request-id": "client-req-xyz",
        "traceparent": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
    }
    response = client.get("/health", headers=headers)

    assert response.status_code == 200
    assert response.headers.get("x-correlation-id") == "client-corr-abc"
    assert response.headers.get("x-request-id") == "client-req-xyz"


def test_fastapi_correlation_middleware_generates_when_missing() -> None:
    """FastAPI request middleware creates correlation and request IDs when absent."""
    client = TestClient(app)
    response = client.get("/health")

    assert response.status_code == 200
    assert response.headers.get("x-correlation-id") is not None
    assert response.headers.get("x-request-id") is not None


def test_worker_preserves_messaging_trace_context_on_retry_and_dlq() -> None:
    """Worker preserves W3C traceparent and correlation IDs on retry and DLQ routing."""
    worker = EventWorker(redis_store=MagicMock())
    channel = MagicMock()

    inbound_headers = {
        "traceparent": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
        "x-correlation-id": "async-corr-999",
        "x-request-id": "async-req-999",
    }
    props = BasicProperties(
        content_type="application/json",
        headers=inbound_headers,
    )

    # Test retry dispatching
    worker._retry_message(
        channel=channel,
        body=b'{"eventId":"evt-1"}',
        properties=props,
        routing_key="user.registered",
        new_retry_count=1,
    )
    published_retry_props = channel.basic_publish.call_args[1]["properties"]
    assert published_retry_props.headers["x-retry-count"] == 1
    assert (
        published_retry_props.headers["traceparent"]
        == "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"
    )
    assert published_retry_props.headers["x-correlation-id"] == "async-corr-999"

    # Test dead letter dispatching
    worker._dead_letter(
        channel=channel,
        body=b'{"eventId":"evt-1"}',
        properties=props,
        routing_key="user.registered",
        retry_count=3,
        death_reason="terminal poison payload",
    )
    published_dlq_props = channel.basic_publish.call_args[1]["properties"]
    assert published_dlq_props.headers["x-death-reason"] == "terminal poison payload"
    assert (
        published_dlq_props.headers["traceparent"]
        == "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"
    )
    assert published_dlq_props.headers["x-correlation-id"] == "async-corr-999"
