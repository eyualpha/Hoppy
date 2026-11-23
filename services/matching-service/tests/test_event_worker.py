import json
from unittest.mock import MagicMock

import fakeredis.aioredis
import pytest
from pika.spec import BasicProperties

from app.consumers.event_worker import EventWorker
from app.services.redis_store import RedisStore


@pytest.fixture
def fake_redis() -> RedisStore:
    client = fakeredis.aioredis.FakeRedis(decode_responses=True)
    return RedisStore(redis_client=client)


@pytest.fixture
def worker(fake_redis: RedisStore) -> EventWorker:
    return EventWorker(
        redis_store=fake_redis,
        rabbitmq_url="amqp://localhost:5672",
        max_retries=3,
        retry_delay_ms=10,
    )


@pytest.mark.anyio
async def test_user_registered_projects_interests_and_evicts_cache(
    worker: EventWorker, fake_redis: RedisStore
) -> None:
    user_id = "user-100"
    # Pre-populate stale cache
    await fake_redis.setex(f"rec:hobbies:{user_id}", 3600, '[{"hobbyId":"old"}]')

    payload = {
        "eventId": "evt-reg-1",
        "eventType": "user.registered",
        "timestamp": "2026-11-23T10:00:00Z",
        "version": 1,
        "data": {
            "userId": user_id,
            "email": "user100@example.com",
            "username": "climber100",
            "interests": ["rock climbing", "bouldering", "hiking"],
        },
    }

    result = await worker.process_event("user.registered", payload)
    assert result is True

    # Interests stored in Redis set
    interests = await fake_redis.smembers(f"user:interests:{user_id}")
    assert interests == {"rock climbing", "bouldering", "hiking"}

    # Recommendation cache evicted
    assert await fake_redis.get(f"rec:hobbies:{user_id}") is None

    # Marked as processed
    assert await fake_redis.get("processed_events:matching:evt-reg-1") == "1"


@pytest.mark.anyio
async def test_user_updated_replaces_interests_and_evicts_cache(
    worker: EventWorker, fake_redis: RedisStore
) -> None:
    user_id = "user-200"
    # Existing interests and cached recs
    await fake_redis.sadd(
        f"user:interests:{user_id}", "old interest 1", "old interest 2"
    )
    await fake_redis.setex(f"rec:hobbies:{user_id}", 3600, '[{"hobbyId":"cached"}]')

    payload = {
        "eventId": "evt-upd-1",
        "eventType": "user.updated",
        "timestamp": "2026-11-23T10:05:00Z",
        "version": 1,
        "data": {
            "userId": user_id,
            "email": "user200@example.com",
            "username": "user200",
            "interests": ["pottery", "ceramics"],
        },
    }

    result = await worker.process_event("user.updated", payload)
    assert result is True

    # Old interests replaced with new ones
    interests = await fake_redis.smembers(f"user:interests:{user_id}")
    assert interests == {"pottery", "ceramics"}

    # Recommendation cache evicted
    assert await fake_redis.get(f"rec:hobbies:{user_id}") is None


@pytest.mark.anyio
async def test_event_created_and_review_created_safe_noop(
    worker: EventWorker, fake_redis: RedisStore
) -> None:
    # event.created
    res1 = await worker.process_event(
        "event.created",
        {
            "eventId": "evt-c-1",
            "eventType": "event.created",
            "data": {
                "id": "e-1",
                "title": "Weekend Climb",
                "hobbyId": "h-1",
            },
        },
    )
    assert res1 is True

    # review.created
    res2 = await worker.process_event(
        "review.created",
        {
            "eventId": "evt-r-1",
            "eventType": "review.created",
            "data": {
                "targetId": "h-1",
                "targetType": "HOBBY",
                "rating": 5,
                "aggregateAvg": 4.5,
            },
        },
    )
    assert res2 is True


@pytest.mark.anyio
async def test_idempotent_duplicate_events(
    worker: EventWorker, fake_redis: RedisStore
) -> None:
    user_id = "user-300"
    payload = {
        "eventId": "evt-dedup-1",
        "eventType": "user.registered",
        "data": {
            "userId": user_id,
            "interests": ["cycling"],
        },
    }

    # First delivery
    assert await worker.process_event("user.registered", payload) is True
    assert await fake_redis.smembers(f"user:interests:{user_id}") == {"cycling"}

    # Mutate state out of band to prove second delivery is a no-op
    await fake_redis.delete(f"user:interests:{user_id}")

    # Re-delivery of same eventId
    assert await worker.process_event("user.registered", payload) is True
    # Should NOT have re-added cycling because it was recognized as duplicate
    assert await fake_redis.smembers(f"user:interests:{user_id}") == set()


def test_on_message_retry_and_dead_letter(worker: EventWorker) -> None:
    channel = MagicMock()
    method = MagicMock()
    method.routing_key = "user.registered"
    method.delivery_tag = 42

    # Injected transient failure
    async def transient_error(
        routing_key: str, payload: dict, retry_count: int
    ) -> None:
        raise RuntimeError("Transient database lock")

    worker.failure_hook = transient_error

    body = json.dumps(
        {
            "eventId": "evt-retry-test",
            "eventType": "user.registered",
            "data": {"userId": "u-1", "interests": ["art"]},
        }
    ).encode("utf-8")

    # Attempt 1: retry_count = 0 -> should dispatch to retry queue
    props1 = BasicProperties(headers={"x-retry-count": 0})
    worker.on_message(channel, method, props1, body)

    # Channel should acknowledge from main queue and publish to retry queue
    channel.basic_ack.assert_called_with(delivery_tag=42)
    assert channel.basic_publish.call_count == 1
    call_args = channel.basic_publish.call_args[1]
    assert call_args["routing_key"] == "matching_events_retry"
    assert call_args["properties"].headers["x-retry-count"] == 1

    channel.reset_mock()

    # Attempt 4: retry_count = 3 (exhausted) -> dead-letter to hoppy_dlx
    props4 = BasicProperties(headers={"x-retry-count": 3})
    worker.on_message(channel, method, props4, body)

    channel.basic_ack.assert_called_with(delivery_tag=42)
    assert channel.basic_publish.call_count == 1
    dlq_args = channel.basic_publish.call_args[1]
    assert dlq_args["exchange"] == "hoppy_dlx"
    assert dlq_args["properties"].headers["x-retry-count"] == 3
    assert "Transient database lock" in dlq_args["properties"].headers["x-death-reason"]


def test_on_message_poison_pill_dead_lettered(worker: EventWorker) -> None:
    channel = MagicMock()
    method = MagicMock()
    method.routing_key = "user.registered"
    method.delivery_tag = 99

    poison_body = b"NOT_A_VALID_JSON_STRING{{{}"
    props = BasicProperties(headers={})

    worker.on_message(channel, method, props, poison_body)

    # Immediately dead-lettered to hoppy_dlx without retry
    channel.basic_ack.assert_called_with(delivery_tag=99)
    assert channel.basic_publish.call_count == 1
    dlq_args = channel.basic_publish.call_args[1]
    assert dlq_args["exchange"] == "hoppy_dlx"
    assert "JSON parse error" in dlq_args["properties"].headers["x-death-reason"]
