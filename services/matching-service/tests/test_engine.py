from app.services.engine import MatchingEngine, normalize_hobby, serialize_mongo_id


def test_serialize_mongo_id() -> None:
    # Test _id fallback
    doc_with_underscore = {"_id": "6732389abcdef01234567890", "name": "Bouldering"}
    assert serialize_mongo_id(doc_with_underscore) == "6732389abcdef01234567890"

    # Test explicit id preference
    doc_with_id = {
        "_id": "6732389abcdef01234567890",
        "id": "bouldering-slug",
        "name": "Bouldering",
    }
    assert serialize_mongo_id(doc_with_id) == "bouldering-slug"

    # Test missing id
    assert serialize_mongo_id({"name": "No ID"}) == ""


def test_normalize_hobby() -> None:
    doc = {
        "_id": "6543210fedcba98765432100",
        "name": "Rock Climbing",
        "description": "Indoor and outdoor climbing",
        "tags": ["climbing", "adventure"],
    }
    normalized = normalize_hobby(doc)
    assert normalized["hobbyId"] == "6543210fedcba98765432100"
    assert normalized["id"] == "6543210fedcba98765432100"
    assert normalized["_id"] == "6543210fedcba98765432100"


def test_calculate_hobby_matches_ranking() -> None:
    engine = MatchingEngine()
    user_interests = ["rock climbing", "bouldering", "mountaineering"]

    hobbies = [
        {
            "_id": "hobby-1",
            "name": "Cooking Class",
            "description": "Learn to cook Italian pasta, pizza, and desserts",
            "tags": ["food", "culinary", "italian"],
        },
        {
            "_id": "hobby-2",
            "name": "Rock Climbing & Bouldering",
            "description": "Indoor bouldering walls and outdoor rock climbing routes",
            "tags": ["rock climbing", "bouldering", "mountaineering", "sports"],
        },
        {
            "_id": "hobby-3",
            "name": "Hiking and Trekking",
            "description": "Scenic mountain trails and outdoor hiking expeditions",
            "tags": ["outdoors", "mountains", "trails"],
        },
    ]

    results = engine.calculate_hobby_matches(user_interests, hobbies)
    assert len(results) == 3

    # Rock climbing should be the highest score
    assert results[0]["hobbyId"] == "hobby-2"
    assert results[0]["name"] == "Rock Climbing & Bouldering"
    assert results[0]["score"] > 0.3

    # All scores should be strictly within [0.0, 1.0]
    for r in results:
        assert 0.0 <= r["score"] <= 1.0

    # Scores must be sorted descending
    for i in range(len(results) - 1):
        assert results[i]["score"] >= results[i + 1]["score"]


def test_empty_interests_returns_empty() -> None:
    engine = MatchingEngine()
    hobbies = [{"_id": "h1", "name": "Pottery", "description": "Clay sculpting"}]
    assert engine.calculate_hobby_matches([], hobbies) == []
    assert engine.calculate_hobby_matches(["   "], hobbies) == []


def test_empty_catalog_returns_empty() -> None:
    engine = MatchingEngine()
    assert engine.calculate_hobby_matches(["pottery", "crafts"], []) == []


def test_unusable_vocabulary_does_not_throw() -> None:
    engine = MatchingEngine()
    # All stop words in english TfidfVectorizer
    user_interests = ["the", "and", "is", "at"]
    hobbies = [
        {"_id": "h1", "name": "the", "description": "and or", "tags": ["is", "at"]}
    ]

    # Should safely return empty list without raising ValueError
    results = engine.calculate_hobby_matches(user_interests, hobbies)
    assert isinstance(results, list)
    assert len(results) == 0


def test_stable_tie_breaking() -> None:
    engine = MatchingEngine()
    user_interests = ["chess"]
    # Two identical hobbies with different IDs
    hobbies = [
        {"_id": "hobby-b", "name": "Gardening", "description": "Planting trees"},
        {"_id": "hobby-a", "name": "Gardening", "description": "Planting trees"},
    ]
    results = engine.calculate_hobby_matches(user_interests, hobbies)
    assert len(results) == 2
    # Both scores are 0.0, so secondary sort is ascending hobbyId
    assert results[0]["hobbyId"] == "hobby-a"
    assert results[1]["hobbyId"] == "hobby-b"
