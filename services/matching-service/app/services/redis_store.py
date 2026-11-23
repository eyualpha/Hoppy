from typing import Optional, Set

from redis.asyncio import Redis, from_url


class RedisStore:
    def __init__(
        self,
        redis_client: Optional[Redis] = None,
        redis_url: Optional[str] = None,
    ) -> None:
        self._client = redis_client
        self._url = redis_url or "redis://localhost:6379/0"

    async def get_client(self) -> Redis:
        if self._client is None:
            self._client = from_url(self._url, decode_responses=True)
        return self._client

    async def get(self, key: str) -> Optional[str]:
        client = await self.get_client()
        return await client.get(key)

    async def setex(self, key: str, seconds: int, value: str) -> None:
        client = await self.get_client()
        await client.set(key, value, ex=seconds)

    async def smembers(self, key: str) -> Set[str]:
        client = await self.get_client()
        members = await client.smembers(key)
        return set(members) if members else set()

    async def sadd(self, key: str, *members: str) -> int:
        if not members:
            return 0
        client = await self.get_client()
        return await client.sadd(key, *members)

    async def delete(self, *keys: str) -> int:
        if not keys:
            return 0
        client = await self.get_client()
        return await client.delete(*keys)

    async def ping(self) -> bool:
        try:
            client = await self.get_client()
            return bool(await client.ping())
        except Exception:
            return False

    async def close(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None
