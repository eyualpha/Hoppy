import fakeredis.aioredis
import pytest

from app.services.redis_store import RedisStore


@pytest.mark.anyio
async def test_redis_store_operations() -> None:
    fake_client = fakeredis.aioredis.FakeRedis(decode_responses=True)
    store = RedisStore(redis_client=fake_client)

    # Test ping
    assert await store.ping() is True

    # Test get / setex
    await store.setex("test:key", 3600, "test_value")
    val = await store.get("test:key")
    assert val == "test_value"

    # Test sadd / smembers
    await store.sadd("user:interests:user-1", "climbing", "pottery", "photography")
    members = await store.smembers("user:interests:user-1")
    assert members == {"climbing", "pottery", "photography"}

    # Test delete
    del_count = await store.delete("test:key", "user:interests:user-1")
    assert del_count == 2
    assert await store.get("test:key") is None
    assert await store.smembers("user:interests:user-1") == set()

    await store.close()
