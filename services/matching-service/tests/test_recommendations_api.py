from typing import Any, Dict, List

import fakeredis.aioredis
import pytest
from fastapi.testclient import TestClient

from app.main import app, hobby_client, redis_store

SAMPLE_HOBBIES: List[Dict[str, Any]] = [
    {
        "_id": "h-1",
        "name": "Bouldering & Climbing",
        "description": "Indoor climbing and bouldering for all fitness levels",
        "tags": ["climbing", "bouldering", "sports"],
    },
    {
        "_id": "h-2",
        "name": "Pottery & Ceramics",
        "description": "Wheel throwing and hand building with clay",
        "tags": ["pottery", "clay", "art", "crafts"],
    },
    {
        "_id": "h-3",
        "name": "Landscape Photography",
        "description": "Outdoor photography focusing on nature and cityscapes",
        "tags": ["photography", "camera", "visual-arts"],
    },
    {
        "_id": "h-4",
        "name": "Artisan Bread Baking",
        "description": "Sourdough fermentation and artisanal loaf techniques",
        "tags": ["baking", "cooking", "culinary"],
    },
    {
        "_id": "h-5",
        "name": "Trail Running",
        "description": "Off-road running through forest and mountain paths",
        "tags": ["running", "fitness", "outdoors"],
    },
    {
        "_id": "h-6",
        "name": "Board Games & Strategy",
        "description": "Tabletop gaming nights with Eurogames and RPGs",
        "tags": ["games", "strategy", "tabletop"],
    },
    {
        "_id": "h-7",
        "name": "Urban Gardening",
        "description": "Balcony vegetables, herbs and indoor houseplant care",
        "tags": ["gardening", "plants", "sustainability"],
    },
    {
        "_id": "h-8",
        "name": "Woodworking & Joinery",
        "description": "Traditional woodworking hand tools and small furniture design",
        "tags": ["woodworking", "crafts", "diy"],
    },
    {
        "_id": "h-9",
        "name": "Coffee Brewing & Cupping",
        "description": "Specialty espresso extraction, pour-over methods, and cupping",
        "tags": ["coffee", "culinary", "tasting"],
    },
    {
        "_id": "h-10",
        "name": "Yoga & Mindfulness",
        "description": "Vinyasa flow sessions with guided breathwork and meditation",
        "tags": ["yoga", "meditation", "wellness"],
    },
    {
        "_id": "h-11",
        "name": "Stand Up Paddleboarding",
        "description": "Calm water SUP sessions, balance training and river tours",
        "tags": ["watersports", "outdoors", "fitness"],
    },
    {
        "_id": "h-12",
        "name": "Acoustic Guitar",
        "description": "Fingerstyle guitar chords, music theory, and group jamming",
        "tags": ["music", "guitar", "creative"],
    },
]


@pytest.fixture(autouse=True)
def setup_test_redis() -> None:
    fake_client = fakeredis.aioredis.FakeRedis(decode_responses=True)
    redis_store._client = fake_client

    # Mock hobby client to return sample catalog
    async def mock_get_hobbies(limit: int = 100) -> List[Dict[str, Any]]:
        return SAMPLE_HOBBIES

    hobby_client.get_hobbies = mock_get_hobbies  # type: ignore


client = TestClient(app)


def test_health_endpoints() -> None:
    # Liveness probe
    res = client.get("/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "healthy"
    assert data["service"] == "matching-service"

    # Readiness probe - healthy
    res_ready = client.get("/health/ready")
    assert res_ready.status_code == 200
    ready_data = res_ready.json()
    assert ready_data["status"] == "ready"
    assert ready_data["redis"] == "connected"


def test_health_readiness_unhealthy() -> None:
    async def mock_failing_ping() -> bool:
        return False

    original_ping = redis_store.ping
    redis_store.ping = mock_failing_ping  # type: ignore
    try:
        res = client.get("/health/ready")
        assert res.status_code == 503
        data = res.json()
        assert data["status"] == "not_ready"
        assert data["redis"] == "disconnected"
    finally:
        redis_store.ping = original_ping


def test_missing_interests_returns_empty_uncached() -> None:
    user_id = "user-no-interests"
    res = client.get(f"/api/recommendations/{user_id}")
    assert res.status_code == 200
    data = res.json()
    assert data["userId"] == user_id
    assert data["recommendations"] == []
    assert data["cached"] is False


def test_missing_catalog_returns_empty_uncached() -> None:
    async def empty_get_hobbies(limit: int = 100) -> List[Dict[str, Any]]:
        return []

    hobby_client.get_hobbies = empty_get_hobbies  # type: ignore

    user_id = "user-empty-catalog"
    client.put(
        f"/api/recommendations/{user_id}/interests",
        json={"interests": ["climbing", "sports"]},
    )

    res = client.get(f"/api/recommendations/{user_id}")
    assert res.status_code == 200
    data = res.json()
    assert data["userId"] == user_id
    assert data["recommendations"] == []
    assert data["cached"] is False


def test_recommendations_computation_caching_and_order() -> None:
    user_id = "user-active-climber"

    # Set user interests in Redis set user:interests:{userId}
    put_res = client.put(
        f"/api/recommendations/{user_id}/interests",
        json={"interests": ["climbing", "bouldering", "sports"]},
    )
    assert put_res.status_code == 200
    assert put_res.json()["interests"] == ["climbing", "bouldering", "sports"]

    # 1. First request -> Cache Miss (cached: false)
    res1 = client.get(f"/api/recommendations/{user_id}")
    assert res1.status_code == 200
    data1 = res1.json()
    assert data1["userId"] == user_id
    assert data1["cached"] is False
    assert len(data1["recommendations"]) <= 10
    assert len(data1["recommendations"]) > 0

    # Top recommendation should be Bouldering & Climbing
    top = data1["recommendations"][0]
    assert top["hobbyId"] == "h-1"
    assert top["name"] == "Bouldering & Climbing"
    assert 0.0 <= top["score"] <= 1.0

    # Verify descending score order
    for i in range(len(data1["recommendations"]) - 1):
        assert (
            data1["recommendations"][i]["score"]
            >= data1["recommendations"][i + 1]["score"]
        )

    # 2. Second request -> Cache Hit (cached: true)
    res2 = client.get(f"/api/recommendations/{user_id}")
    assert res2.status_code == 200
    data2 = res2.json()
    assert data2["userId"] == user_id
    assert data2["cached"] is True
    assert data2["recommendations"] == data1["recommendations"]

    # 3. Test alias endpoint /api/recommendations/{userId}/hobbies
    res_alias = client.get(f"/api/recommendations/{user_id}/hobbies")
    assert res_alias.status_code == 200
    data_alias = res_alias.json()
    assert data_alias["cached"] is True
    assert data_alias["recommendations"] == data1["recommendations"]


def test_cache_invalidation_and_refresh() -> None:
    user_id = "user-cache-test"
    client.put(
        f"/api/recommendations/{user_id}/interests",
        json={"interests": ["pottery", "ceramics"]},
    )

    # Miss
    r1 = client.get(f"/api/recommendations/{user_id}")
    assert r1.json()["cached"] is False
    # Hit
    r2 = client.get(f"/api/recommendations/{user_id}")
    assert r2.json()["cached"] is True

    # Evict cache via DELETE
    del_res = client.delete(f"/api/recommendations/{user_id}/cache")
    assert del_res.status_code == 200
    assert del_res.json()["cacheEvicted"] is True

    # Re-fetch should be cache miss
    r3 = client.get(f"/api/recommendations/{user_id}")
    assert r3.json()["cached"] is False


def test_unusable_vocabulary_graceful_handling() -> None:
    user_id = "user-stop-words"

    # Supply catalog that only has stop words
    async def stop_words_hobbies(limit: int = 100) -> List[Dict[str, Any]]:
        return [
            {"_id": "stop-1", "name": "the and", "description": "is in", "tags": []}
        ]

    hobby_client.get_hobbies = stop_words_hobbies  # type: ignore

    client.put(
        f"/api/recommendations/{user_id}/interests",
        json={"interests": ["the", "and", "in"]},
    )

    # Must NOT fail with 500 error; return empty uncached result
    res = client.get(f"/api/recommendations/{user_id}")
    assert res.status_code == 200
    data = res.json()
    assert data["recommendations"] == []
    assert data["cached"] is False


def test_openapi_spec_endpoint() -> None:
    res = client.get("/api/recommendations/openapi.json")
    assert res.status_code == 200
    data = res.json()
    assert "openapi" in data
    assert "paths" in data
    assert "/api/recommendations/{userId}" in data["paths"]
