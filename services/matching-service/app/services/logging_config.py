import json
import logging
import sys
from contextvars import ContextVar
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from opentelemetry import trace

request_id_var: ContextVar[str] = ContextVar("request_id_var", default="")
correlation_id_var: ContextVar[str] = ContextVar("correlation_id_var", default="")
trace_id_var: ContextVar[str] = ContextVar("trace_id_var", default="")
span_id_var: ContextVar[str] = ContextVar("span_id_var", default="")


def set_request_context(
    correlation_id: Optional[str] = None,
    request_id: Optional[str] = None,
    trace_id: Optional[str] = None,
    span_id: Optional[str] = None,
) -> None:
    """Set request correlation and tracing identifiers in the active context."""
    if correlation_id is not None:
        correlation_id_var.set(correlation_id)
    if request_id is not None:
        request_id_var.set(request_id)
    if trace_id is not None:
        trace_id_var.set(trace_id)
    if span_id is not None:
        span_id_var.set(span_id)


def clear_request_context() -> None:
    """Reset contextvars back to empty defaults."""
    request_id_var.set("")
    correlation_id_var.set("")
    trace_id_var.set("")
    span_id_var.set("")


class CorrelatedJsonFormatter(logging.Formatter):
    """Structured JSON formatter with OpenTelemetry trace and correlation."""

    def __init__(self, service_name: str = "matching-service") -> None:
        super().__init__()
        self.service_name = service_name

    def format(self, record: logging.LogRecord) -> str:
        level_str = record.levelname.lower()
        if level_str == "warning":
            level_str = "warn"

        log_data: Dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": level_str,
            "service": self.service_name,
            "message": record.getMessage(),
        }

        # 1. OpenTelemetry active span correlation
        span = trace.get_current_span()
        span_ctx = span.get_span_context() if span else None
        if span_ctx and span_ctx.is_valid:
            log_data["traceId"] = format(span_ctx.trace_id, "032x")
            log_data["spanId"] = format(span_ctx.span_id, "016x")
        else:
            trace_id = trace_id_var.get()
            span_id = span_id_var.get()
            if trace_id:
                log_data["traceId"] = trace_id
            if span_id:
                log_data["spanId"] = span_id

        # 2. Request context correlation
        request_id = getattr(record, "requestId", None) or request_id_var.get()
        correlation_id = (
            getattr(record, "correlationId", None) or correlation_id_var.get()
        )
        if request_id:
            log_data["requestId"] = request_id
        if correlation_id:
            log_data["correlationId"] = correlation_id

        # 3. Exception formatting
        if record.exc_info:
            log_data["error"] = self.formatException(record.exc_info)

        return json.dumps(log_data)


def setup_logging(
    service_name: str = "matching-service", level: Optional[str] = None
) -> None:
    """Configure root logger to output structured JSON with trace correlation."""
    log_level = level or ("DEBUG" if os_is_dev() else "INFO")
    numeric_level = getattr(logging, log_level.upper(), logging.INFO)

    formatter = CorrelatedJsonFormatter(service_name=service_name)
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(formatter)

    root_logger = logging.getLogger()
    root_logger.setLevel(numeric_level)
    root_logger.handlers = [handler]

    # Normalize noisy third-party loggers
    logging.getLogger("uvicorn.access").handlers = [handler]
    logging.getLogger("pika").setLevel(logging.WARNING)


def os_is_dev() -> bool:
    import os

    return os.getenv("ENVIRONMENT", "development").lower() == "development"
