import os
import sys
from typing import Any, Dict, Optional

from opentelemetry import propagate, trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.trace.propagation.tracecontext import TraceContextTextMapPropagator

_tracer_provider: Optional[TracerProvider] = None


def init_tracing(
    service_name: str = "matching-service",
    endpoint: Optional[str] = None,
) -> Optional[TracerProvider]:
    """Initialize OpenTelemetry tracer provider and OTLP exporter for Jaeger."""
    global _tracer_provider

    is_test = (
        os.getenv("ENVIRONMENT") == "test"
        or os.getenv("NODE_ENV") == "test"
        or "pytest" in sys.modules
        or "PYTEST_CURRENT_TEST" in os.environ
    )
    explicitly_enabled = os.getenv("OTEL_ENABLED", "false").lower() == "true"
    if is_test and not explicitly_enabled:
        return None

    if _tracer_provider is not None:
        return _tracer_provider

    target_endpoint = (
        endpoint
        or os.getenv("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT")
        or os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT")
        or "http://jaeger:4318/v1/traces"
    )

    if not target_endpoint.endswith("/v1/traces"):
        target_endpoint = f"{target_endpoint.rstrip('/')}/v1/traces"

    resource = Resource.create({"service.name": service_name})
    provider = TracerProvider(resource=resource)
    exporter = OTLPSpanExporter(endpoint=target_endpoint)
    span_processor = BatchSpanProcessor(exporter)
    provider.add_span_processor(span_processor)

    trace.set_tracer_provider(provider)
    propagate.set_global_textmap(TraceContextTextMapPropagator())

    _tracer_provider = provider
    return provider


def shutdown_tracing() -> None:
    """Flush pending trace spans and cleanly terminate the OpenTelemetry SDK."""
    global _tracer_provider
    if _tracer_provider is not None:
        try:
            _tracer_provider.shutdown()
        except Exception:
            pass
        finally:
            _tracer_provider = None


def get_active_trace_context() -> Dict[str, str]:
    """Extract active traceId, spanId, and W3C traceparent from context."""
    span = trace.get_current_span()
    span_ctx = span.get_span_context()
    if span_ctx and span_ctx.is_valid:
        trace_id = format(span_ctx.trace_id, "032x")
        span_id = format(span_ctx.span_id, "016x")
        flags = format(span_ctx.trace_flags, "02x")
        return {
            "traceId": trace_id,
            "spanId": span_id,
            "traceparent": f"00-{trace_id}-{span_id}-{flags}",
        }
    return {}


def extract_carrier_context(carrier: Dict[str, Any]) -> Any:
    """Extract OpenTelemetry context from carrier headers (e.g. HTTP or AMQP)."""
    normalized = {str(k).lower(): str(v) for k, v in carrier.items() if v is not None}
    return TraceContextTextMapPropagator().extract(normalized)
