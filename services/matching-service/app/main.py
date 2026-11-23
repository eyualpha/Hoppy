import asyncio
import json
import logging
import os
import threading
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Request, Response, status
from fastapi.responses import JSONResponse
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import settings
from app.consumers.event_worker import EventWorker
from app.models.schemas import (
    HealthResponse,
    RecommendationResponse,
    UserInterestsUpdate,
)
from app.services.engine import MatchingEngine
from app.services.hobby_client import HobbyClient
from app.services.logging_config import (
    clear_request_context,
    set_request_context,
    setup_logging,
)
from app.services.metrics import (
    CONTENT_TYPE_LATEST,
    PrometheusMetricsMiddleware,
    generate_latest,
)
from app.services.redis_store import RedisStore
from app.services.tracing import init_tracing, shutdown_tracing

setup_logging("matching-service")
init_tracing("matching-service")

logger = logging.getLogger(__name__)

_start_time = time.time()

engine = MatchingEngine()
redis_store = RedisStore(redis_url=settings.redis_url)
hobby_client = HobbyClient(base_url=settings.hobby_service_url)

event_worker: Optional[EventWorker] = None
_worker_thread: Optional[threading.Thread] = None


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Manage application startup and shutdown lifecycle."""
    global event_worker, _worker_thread
    enable_worker = os.getenv("ENABLE_EVENT_WORKER", "false").lower() == "true"
    if enable_worker:
        try:
            event_worker = EventWorker(redis_store=redis_store)
            _worker_thread = threading.Thread(
                target=event_worker.start_consuming, daemon=True
            )
            _worker_thread.start()
            logger.info("Started EventWorker background thread.")
        except Exception as e:
            logger.warning("Could not start EventWorker thread: %s", e)
    yield
    if event_worker:
        event_worker.stop()
    shutdown_tracing()


app = FastAPI(
    title="Hoppy Matching Service",
    version="1.0.0",
    description="Vector similarity and recommendation microservice for Hoppy",
    lifespan=lifespan,
)


class RequestCorrelationMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        correlation_id = (
            request.headers.get("x-correlation-id")
            or request.headers.get("x-request-id")
            or str(uuid.uuid4())
        )
        request_id = request.headers.get("x-request-id") or correlation_id

        traceparent = request.headers.get("traceparent")
        trace_id = ""
        span_id = ""
        if (
            traceparent
            and traceparent.startswith("00-")
            and len(traceparent.split("-")) >= 4
        ):
            parts = traceparent.split("-")
            trace_id = parts[1]
            span_id = parts[2]
        else:
            trace_id = correlation_id.replace("-", "").ljust(32, "0")[:32]
            span_id = str(uuid.uuid4()).replace("-", "")[:16]

        set_request_context(
            correlation_id=correlation_id,
            request_id=request_id,
            trace_id=trace_id,
            span_id=span_id,
        )

        try:
            response = await call_next(request)
            response.headers["x-correlation-id"] = correlation_id
            response.headers["x-request-id"] = request_id
            return response
        finally:
            clear_request_context()


app.add_middleware(RequestCorrelationMiddleware)
app.add_middleware(PrometheusMetricsMiddleware, service_name="matching-service")

FastAPIInstrumentor.instrument_app(app)


@app.get("/metrics")
def metrics() -> Response:
    """Expose Prometheus metrics in exposition format."""
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)


@app.get("/health", response_model=HealthResponse)
def health() -> Dict[str, Any]:
    """Liveness probe responding with service status."""
    return {
        "status": "healthy",
        "service": "matching-service",
        "environment": settings.environment,
        "uptime": round(time.time() - _start_time, 2),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/health/ready", response_model=HealthResponse)
@app.get("/ready", response_model=HealthResponse)
async def health_ready() -> JSONResponse:
    """Readiness probe checking backing Redis & RabbitMQ connectivity."""
    checks: Dict[str, str] = {}
    is_ready = True

    # 1. Bounded Redis ping (<= 150ms timeout)
    try:
        is_redis_healthy = await asyncio.wait_for(redis_store.ping(), timeout=0.15)
        checks["redis"] = "UP" if is_redis_healthy else "DOWN"
        if not is_redis_healthy:
            is_ready = False
    except Exception:
        checks["redis"] = "DOWN"
        is_ready = False

    # 2. RabbitMQ check if EventWorker is active
    if event_worker is not None:
        checks["rabbitmq"] = "UP" if event_worker.is_connected() else "DOWN"
        if checks["rabbitmq"] != "UP":
            is_ready = False

    status_code = (
        status.HTTP_200_OK if is_ready else status.HTTP_503_SERVICE_UNAVAILABLE
    )
    content = {
        "status": "ready" if is_ready else "not_ready",
        "service": "matching-service",
        "environment": settings.environment,
        "redis": "connected" if checks.get("redis") == "UP" else "disconnected",
        "checks": checks,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    return JSONResponse(status_code=status_code, content=content)


@app.get("/api/recommendations/openapi.json", include_in_schema=False)
def get_openapi_spec() -> Dict[str, Any]:
    """Expose OpenAPI spec under Gateway proxy path /api/recommendations."""
    return app.openapi()


@app.post(
    "/api/recommendations/catalog/refresh",
    summary="Force refresh of hobby catalog from Hobby Service into Redis",
)
async def refresh_catalog() -> Dict[str, Any]:
    """Force re-fetch active hobby catalog from Hobby Service and update Redis cache."""
    catalog = await hobby_client.get_hobbies(limit=100)
    if catalog:
        await redis_store.setex("catalog:hobbies", 300, json.dumps(catalog))
    return {"success": True, "count": len(catalog)}


@app.post(
    "/internal/events/consume",
    summary="Direct internal event consumer endpoint for projection and tests",
)
async def consume_internal_event(body: Dict[str, Any]) -> Dict[str, Any]:
    """Process a domain event directly through the matching event worker logic."""
    routing_key = body.get("eventType") or body.get("routingKey") or ""
    worker = event_worker or EventWorker(redis_store=redis_store)
    success = await worker.process_event(routing_key, body)
    return {"success": success, "routingKey": routing_key}


@app.get(
    "/api/recommendations/{userId}",
    response_model=RecommendationResponse,
    summary="Get personalized hobby recommendations for user",
)
@app.get(
    "/api/recommendations/{userId}/hobbies",
    response_model=RecommendationResponse,
    summary="Get personalized hobby recommendations for user (alias)",
)
@app.get(
    "/recommendations/{userId}",
    response_model=RecommendationResponse,
    include_in_schema=False,
)
async def get_recommendations(userId: str) -> RecommendationResponse:
    """Compute and return top-10 recommended hobbies for a user.

    Uses Redis cache under `rec:hobbies:{userId}` with a 3600-second TTL.
    On cache miss, vectorizes user interests against hobby catalog using TF-IDF.
    Returns empty uncached response if interests or catalog are missing.
    Handles unusable vocabulary gracefully without throwing exceptions.
    """
    cache_key = f"rec:hobbies:{userId}"

    # 1. Check Redis cache
    cached_data = await redis_store.get(cache_key)
    if cached_data:
        try:
            cached_recs = json.loads(cached_data)
            return RecommendationResponse(
                userId=userId,
                recommendations=cached_recs,
                cached=True,
            )
        except Exception:
            pass

    # 2. Fetch user interests from Redis Set `user:interests:{userId}`
    interests_set = await redis_store.smembers(f"user:interests:{userId}")
    if not interests_set:
        # Missing interests -> return empty uncached result
        return RecommendationResponse(
            userId=userId,
            recommendations=[],
            cached=False,
        )

    # 3. Retrieve catalog from Redis cache or Hobby Service
    catalog: List[Dict[str, Any]] = []
    cached_catalog = await redis_store.get("catalog:hobbies")
    if cached_catalog:
        try:
            catalog = json.loads(cached_catalog)
        except Exception:
            catalog = []

    if not catalog:
        catalog = await hobby_client.get_hobbies(limit=100)
        if catalog:
            try:
                await redis_store.setex("catalog:hobbies", 300, json.dumps(catalog))
            except Exception:
                pass

    if not catalog:
        # Missing catalog -> return empty uncached result
        return RecommendationResponse(
            userId=userId,
            recommendations=[],
            cached=False,
        )

    # 4. Compute TF-IDF Cosine Similarity Ranking
    ranked = engine.calculate_hobby_matches(list(interests_set), catalog)
    if not ranked:
        # Unusable vocabulary or empty rankings -> return empty uncached result
        return RecommendationResponse(
            userId=userId,
            recommendations=[],
            cached=False,
        )

    # Cap at top 10 recommendations
    top_ten = ranked[:10]

    # 5. Cache results in Redis for 3600 seconds per REQ-MATCH-003
    try:
        await redis_store.setex(
            cache_key,
            settings.cache_ttl_seconds,
            json.dumps(top_ten),
        )
    except Exception:
        pass

    return RecommendationResponse(
        userId=userId,
        recommendations=top_ten,
        cached=False,
    )


@app.get(
    "/api/recommendations/{userId}/interests",
    summary="Get user interests currently stored in Redis",
)
async def get_user_interests(userId: str) -> Dict[str, Any]:
    """Retrieve string interest tags stored in Redis set `user:interests:{userId}`."""
    interests = await redis_store.smembers(f"user:interests:{userId}")
    return {"userId": userId, "interests": sorted(list(interests))}


@app.put(
    "/api/recommendations/{userId}/interests",
    summary="Set user interests in Redis and invalidate recommendation cache",
)
async def update_user_interests(
    userId: str, body: UserInterestsUpdate
) -> Dict[str, Any]:
    """Update interest tags in Redis set user:interests and evict cache."""
    key = f"user:interests:{userId}"
    await redis_store.delete(key)
    if body.interests:
        await redis_store.sadd(key, *body.interests)
    await redis_store.delete(f"rec:hobbies:{userId}")
    return {"userId": userId, "interests": body.interests, "cacheEvicted": True}


@app.delete(
    "/api/recommendations/{userId}/cache",
    summary="Invalidate recommendation cache for user",
)
@app.post(
    "/api/recommendations/{userId}/refresh",
    summary="Refresh / invalidate recommendation cache for user",
)
async def invalidate_recommendation_cache(userId: str) -> Dict[str, Any]:
    """Evict cached recommendations from `rec:hobbies:{userId}`."""
    deleted = await redis_store.delete(f"rec:hobbies:{userId}")
    return {"userId": userId, "cacheEvicted": bool(deleted)}
