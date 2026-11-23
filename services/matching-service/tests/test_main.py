import time
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["service"] == "matching-service"
    assert "uptime" in data
    assert "timestamp" in data


def test_health_ready_healthy() -> None:
    with patch("app.main.redis_store.ping", new=AsyncMock(return_value=True)):
        start = time.time()
        response = client.get("/health/ready")
        duration = time.time() - start

        assert duration < 0.2  # Bounded within 200ms per SRS NFR-OBS-002
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ready"
        assert data["checks"]["redis"] == "UP"
        assert data["redis"] == "connected"


def test_ready_alias_healthy() -> None:
    with patch("app.main.redis_store.ping", new=AsyncMock(return_value=True)):
        response = client.get("/ready")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ready"
        assert data["checks"]["redis"] == "UP"


def test_health_ready_unhealthy() -> None:
    with patch("app.main.redis_store.ping", new=AsyncMock(return_value=False)):
        response = client.get("/health/ready")
        assert response.status_code == 503
        data = response.json()
        assert data["status"] == "not_ready"
        assert data["checks"]["redis"] == "DOWN"
        assert data["redis"] == "disconnected"


def test_health_ready_timeout_recovers() -> None:
    async def slow_ping():
        import asyncio

        await asyncio.sleep(0.5)
        return True

    with patch("app.main.redis_store.ping", new=slow_ping):
        start = time.time()
        response = client.get("/health/ready")
        duration = time.time() - start

        # Must bound and fail quickly within 200ms
        assert duration < 0.25
        assert response.status_code == 503
        data = response.json()
        assert data["status"] == "not_ready"
        assert data["checks"]["redis"] == "DOWN"
