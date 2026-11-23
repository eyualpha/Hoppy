import asyncio
import json
import logging
from typing import Any, Callable, Dict, Optional

import pika
from pika.adapters.blocking_connection import BlockingChannel
from pika.spec import Basic, BasicProperties

from app.config import settings
from app.services.logging_config import (
    clear_request_context,
    correlation_id_var,
    request_id_var,
    set_request_context,
    span_id_var,
    trace_id_var,
)
from app.services.redis_store import RedisStore

logger = logging.getLogger(__name__)


def _run_coroutine_sync(coro: Any) -> Any:
    """Helper to run async Redis operations synchronously in worker callbacks."""
    try:
        loop = asyncio.get_event_loop()
    except RuntimeError:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)

    if loop.is_running():
        import concurrent.futures

        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
            return pool.submit(asyncio.run, coro).result()
    return loop.run_until_complete(coro)


class EventWorker:
    """RabbitMQ worker for Matching Service.

    Consumes user.registered and user.updated events to project user interests into
    Redis sets and evict stale recommendation caches.

    Architecture Policy:
    - user.registered populates user:interests:{userId} and invalidates
      rec:hobbies:{userId}.
    - user.updated replaces user:interests:{userId} and invalidates
      rec:hobbies:{userId}.
    - event.created and review.created do NOT alter TF-IDF feature weights
      or invent ungrounded ranking signals; they are safely acknowledged
      without modifying the similarity matrix.
    - Transient errors are retried up to max_retries (3) via
      matching_events_retry queue.
    - Exhausted retries and unparseable poison messages route to hoppy_dlx.
    """

    def __init__(
        self,
        redis_store: Optional[RedisStore] = None,
        rabbitmq_url: Optional[str] = None,
        queue_name: str = "matching_events_q",
        exchange: str = "hoppy_topic_exchange",
        dlx_exchange: str = "hoppy_dlx",
        dlq_name: str = "dead_letter_q",
        secondary_dlq_name: str = "matching_dlq",
        retry_queue: str = "matching_events_retry",
        max_retries: int = 3,
        retry_delay_ms: int = 1000,
    ) -> None:
        self.redis_store = redis_store or RedisStore(redis_url=settings.redis_url)
        self.rabbitmq_url = rabbitmq_url or settings.rabbitmq_url
        self.queue_name = queue_name
        self.exchange = exchange
        self.dlx_exchange = dlx_exchange
        self.dlq_name = dlq_name
        self.secondary_dlq_name = secondary_dlq_name
        self.retry_queue = retry_queue
        self.max_retries = max_retries
        self.retry_delay_ms = retry_delay_ms

        self.bindings = ["user.registered", "user.updated", "event.created"]
        self.failure_hook: Optional[Callable[..., Any]] = None
        self._running = False
        self._connection: Optional[pika.BlockingConnection] = None
        self._channel: Optional[BlockingChannel] = None

    async def process_event(
        self,
        routing_key: str,
        payload: Dict[str, Any],
        headers: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Asynchronously process a parsed domain event."""
        if self.failure_hook:
            retry_count = int((headers or {}).get("x-retry-count", 0))
            res = self.failure_hook(routing_key, payload, retry_count)
            if asyncio.iscoroutine(res):
                await res

        event_id = payload.get("eventId")
        data = payload.get("data") or {}

        # Idempotency deduplication
        if event_id:
            dedup_key = f"processed_events:matching:{event_id}"
            is_processed = await self.redis_store.get(dedup_key)
            if is_processed:
                logger.info("Event %s already processed; ignoring duplicate.", event_id)
                return True

        if routing_key == "user.registered":
            user_id = data.get("userId")
            interests = data.get("interests") or []
            if user_id:
                key = f"user:interests:{user_id}"
                if interests:
                    cleaned = [str(i).strip() for i in interests if str(i).strip()]
                    if cleaned:
                        await self.redis_store.sadd(key, *cleaned)
                # Evict recommendation cache
                await self.redis_store.delete(f"rec:hobbies:{user_id}")
                logger.info(
                    "Projected user.registered for %s (%d interests); cache evicted.",
                    user_id,
                    len(interests),
                )

        elif routing_key == "user.updated":
            user_id = data.get("userId")
            interests = data.get("interests") or []
            if user_id:
                key = f"user:interests:{user_id}"
                await self.redis_store.delete(key)
                if interests:
                    cleaned = [str(i).strip() for i in interests if str(i).strip()]
                    if cleaned:
                        await self.redis_store.sadd(key, *cleaned)
                # Evict recommendation cache
                await self.redis_store.delete(f"rec:hobbies:{user_id}")
                logger.info(
                    "Projected user.updated for %s (%d interests); cache evicted.",
                    user_id,
                    len(interests),
                )

        elif routing_key == "event.created":
            # Architecture Policy:
            # Matching computes TF-IDF similarity between user interest tags and the
            # hobby catalog descriptions (REQ-MATCH-001-002). Event scheduling does
            # NOT modify the TF-IDF feature space or invent ad-hoc ranking signals.
            # Safely acknowledge without side effects.
            logger.info(
                "Acknowledged event.created (%s): TF-IDF ranking signals unchanged.",
                data.get("id"),
            )

        elif routing_key == "review.created":
            # Architecture Policy:
            # Reviews update Event Service averageRating and Hobby Service
            # popularity. Matching maintains pure TF-IDF similarity without
            # invented ranking signals.
            logger.info(
                "Acknowledged review.created (%s): ranking unchanged.",
                data.get("targetId"),
            )

        else:
            logger.debug(
                "Received unhandled routing key %s; acknowledging.", routing_key
            )

        # Mark processed with 24h retention
        if event_id:
            await self.redis_store.setex(dedup_key, 86400, "1")

        return True

    def process_event_sync(
        self,
        routing_key: str,
        payload: Dict[str, Any],
        headers: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Synchronous wrapper for process_event."""
        return _run_coroutine_sync(self.process_event(routing_key, payload, headers))

    def setup_topology(self, channel: BlockingChannel) -> None:
        """Declare exchanges, queues, DLQs, and topic bindings."""
        # Main Topic Exchange
        channel.exchange_declare(
            exchange=self.exchange, exchange_type="topic", durable=True
        )

        # Dead Letter Exchange (Fanout)
        channel.exchange_declare(
            exchange=self.dlx_exchange, exchange_type="fanout", durable=True
        )

        # Primary and Service-Specific DLQs
        channel.queue_declare(queue=self.dlq_name, durable=True)
        channel.queue_bind(queue=self.dlq_name, exchange=self.dlx_exchange)

        if self.secondary_dlq_name:
            channel.queue_declare(queue=self.secondary_dlq_name, durable=True)
            channel.queue_bind(
                queue=self.secondary_dlq_name, exchange=self.dlx_exchange
            )

        # Isolated Retry Queue
        channel.queue_declare(
            queue=self.retry_queue,
            durable=True,
            arguments={
                "x-dead-letter-exchange": "",
                "x-dead-letter-routing-key": self.queue_name,
            },
        )

        # Main Queue with DLX fallback
        channel.queue_declare(
            queue=self.queue_name,
            durable=True,
            arguments={
                "x-dead-letter-exchange": self.dlx_exchange,
                "x-dead-letter-routing-key": "",
            },
        )

        # Bindings
        for key in self.bindings:
            channel.queue_bind(
                queue=self.queue_name, exchange=self.exchange, routing_key=key
            )

        channel.basic_qos(prefetch_count=10)
        logger.info(
            "Matching topology configured on queue %s with DLX %s.",
            self.queue_name,
            self.dlx_exchange,
        )

    def _retry_message(
        self,
        channel: BlockingChannel,
        body: bytes,
        properties: Optional[BasicProperties],
        routing_key: str,
        new_retry_count: int,
    ) -> None:
        """Send message to isolated retry queue with exponential backoff delay."""
        headers = dict(properties.headers or {}) if properties else {}
        headers["x-retry-count"] = new_retry_count
        if "traceparent" not in headers and trace_id_var.get() and span_id_var.get():
            headers["traceparent"] = f"00-{trace_id_var.get()}-{span_id_var.get()}-01"
        if "x-correlation-id" not in headers and correlation_id_var.get():
            headers["x-correlation-id"] = correlation_id_var.get()
        if "x-request-id" not in headers and request_id_var.get():
            headers["x-request-id"] = request_id_var.get()
        delay_ms = self.retry_delay_ms * (2 ** (new_retry_count - 1))

        props = BasicProperties(
            delivery_mode=2,
            content_type=properties.content_type if properties else "application/json",
            headers=headers,
            expiration=str(delay_ms),
        )

        channel.basic_publish(
            exchange="",
            routing_key=self.retry_queue,
            body=body,
            properties=props,
        )
        logger.info(
            "Dispatched retry %d for %s (delay %dms) to %s.",
            new_retry_count,
            routing_key,
            delay_ms,
            self.retry_queue,
        )

    def _dead_letter(
        self,
        channel: BlockingChannel,
        body: bytes,
        properties: Optional[BasicProperties],
        routing_key: str,
        retry_count: int,
        death_reason: str,
    ) -> None:
        """Dead-letter poison or exhausted message to hoppy_dlx."""
        headers = dict(properties.headers or {}) if properties else {}
        headers["x-retry-count"] = retry_count
        headers["x-death-reason"] = death_reason
        headers["x-original-queue"] = self.queue_name
        headers["x-original-exchange"] = self.exchange
        headers["x-original-routing-key"] = routing_key
        if "traceparent" not in headers and trace_id_var.get() and span_id_var.get():
            headers["traceparent"] = f"00-{trace_id_var.get()}-{span_id_var.get()}-01"
        if "x-correlation-id" not in headers and correlation_id_var.get():
            headers["x-correlation-id"] = correlation_id_var.get()
        if "x-request-id" not in headers and request_id_var.get():
            headers["x-request-id"] = request_id_var.get()

        props = BasicProperties(
            delivery_mode=2,
            content_type=properties.content_type if properties else "application/json",
            headers=headers,
        )

        channel.basic_publish(
            exchange=self.dlx_exchange,
            routing_key="",
            body=body,
            properties=props,
        )
        logger.error(
            "Message %s dead-lettered to %s. Reason: %s",
            routing_key,
            self.dlx_exchange,
            death_reason,
        )

    def on_message(
        self,
        channel: BlockingChannel,
        method: Basic.Deliver,
        properties: BasicProperties,
        body: bytes,
    ) -> None:
        """Handle incoming message with retry and dead-letter protection."""
        routing_key = method.routing_key
        headers = properties.headers or {} if properties else {}
        retry_count = int(headers.get("x-retry-count", 0))

        traceparent = headers.get("traceparent")
        corr_id = headers.get("x-correlation-id") or headers.get("x-request-id")
        req_id = headers.get("x-request-id") or corr_id

        # 1. Parse JSON payload
        try:
            payload = json.loads(body.decode("utf-8"))
        except Exception as json_err:
            logger.error("Non-JSON poison message: %s", json_err)
            self._dead_letter(
                channel,
                body,
                properties,
                routing_key,
                retry_count,
                death_reason=f"JSON parse error: {json_err}",
            )
            channel.basic_ack(delivery_tag=method.delivery_tag)
            return

        if not corr_id and isinstance(payload, dict):
            corr_id = payload.get("correlationId") or payload.get("eventId") or ""
        if not req_id:
            req_id = corr_id
        if not traceparent and isinstance(payload, dict):
            traceparent = payload.get("traceparent")

        trace_id = ""
        span_id = ""
        if (
            traceparent
            and str(traceparent).startswith("00-")
            and len(str(traceparent).split("-")) >= 4
        ):
            parts = str(traceparent).split("-")
            trace_id = parts[1]
            span_id = parts[2]
        elif corr_id:
            trace_id = str(corr_id).replace("-", "").ljust(32, "0")[:32]

        set_request_context(
            correlation_id=str(corr_id or ""),
            request_id=str(req_id or ""),
            trace_id=trace_id,
            span_id=span_id,
        )

        # 2. Process message
        try:
            self.process_event_sync(routing_key, payload, headers)
            channel.basic_ack(delivery_tag=method.delivery_tag)
        except Exception as exc:
            logger.warning(
                "Failure processing %s (retry %d): %s",
                routing_key,
                retry_count + 1,
                exc,
            )
            if retry_count < self.max_retries:
                self._retry_message(
                    channel, body, properties, routing_key, retry_count + 1
                )
            else:
                self._dead_letter(
                    channel,
                    body,
                    properties,
                    routing_key,
                    retry_count,
                    death_reason=str(exc),
                )
            channel.basic_ack(delivery_tag=method.delivery_tag)
        finally:
            clear_request_context()

    def start_consuming(self) -> None:
        """Connect and begin consuming messages in a blocking loop."""
        self._running = True
        try:
            params = pika.URLParameters(self.rabbitmq_url)
            self._connection = pika.BlockingConnection(params)
            self._channel = self._connection.channel()
            self.setup_topology(self._channel)

            self._channel.basic_consume(
                queue=self.queue_name,
                on_message_callback=self.on_message,
                auto_ack=False,
            )
            logger.info("EventWorker listening on RabbitMQ queue %s", self.queue_name)
            self._channel.start_consuming()
        except Exception as e:
            logger.warning("EventWorker stopped or connection failed: %s", e)
        finally:
            self.stop()

    def is_connected(self) -> bool:
        """Report whether connection and channel are open and active."""
        return bool(
            self._connection
            and self._connection.is_open
            and self._channel
            and self._channel.is_open
        )

    def stop(self) -> None:
        """Gracefully stop consuming and close connections."""
        self._running = False
        if self._channel and self._channel.is_open:
            try:
                self._channel.stop_consuming()
                self._channel.close()
            except Exception:
                pass
        if self._connection and self._connection.is_open:
            try:
                self._connection.close()
            except Exception:
                pass
        self._channel = None
        self._connection = None


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    worker = EventWorker()
    worker.start_consuming()
