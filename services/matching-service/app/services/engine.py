from typing import Any, Dict, List

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


def serialize_mongo_id(doc: Dict[str, Any]) -> str:
    """Extract and serialize MongoDB _id or id to a stable string id."""
    raw_id = doc.get("id") or doc.get("_id")
    if raw_id is None:
        return ""
    return str(raw_id)


def normalize_hobby(doc: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize a hobby document ensuring stable id/hobbyId string serialization."""
    doc_copy = dict(doc)
    stable_id = serialize_mongo_id(doc_copy)
    doc_copy["id"] = stable_id
    doc_copy["hobbyId"] = stable_id
    if "_id" in doc_copy:
        doc_copy["_id"] = stable_id
    return doc_copy


class MatchingEngine:
    def __init__(self) -> None:
        self.vectorizer = TfidfVectorizer(stop_words="english")

    def calculate_hobby_matches(
        self,
        user_interests: List[str],
        hobbies: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        """Compute TF-IDF cosine similarity scores between user interests
        and hobby catalog.

        Returns ranked recommendations with scores bounded [0.0, 1.0]
        in descending order.
        Handles unusable vocabulary gracefully without throwing exceptions.
        """
        if not user_interests or not hobbies:
            return []

        # Sanitize user profile text
        cleaned_interests = [
            str(tag).strip() for tag in user_interests if str(tag).strip()
        ]
        if not cleaned_interests:
            return []

        user_profile_text = " ".join(cleaned_interests).strip()
        if not user_profile_text:
            return []

        # Prepare and normalize hobbies
        prepared_hobbies: List[Dict[str, Any]] = []
        hobby_texts: List[str] = []

        for h in hobbies:
            normalized = normalize_hobby(h)
            h_id = normalized["hobbyId"]
            if not h_id:
                continue

            name = str(normalized.get("name") or "").strip()
            desc = str(normalized.get("description") or "").strip()
            tags = normalized.get("tags") or []
            if isinstance(tags, list):
                tags_str = " ".join(str(t).strip() for t in tags if str(t).strip())
            else:
                tags_str = str(tags)

            combined_text = f"{name} {desc} {tags_str}".strip()
            prepared_hobbies.append(normalized)
            hobby_texts.append(combined_text)

        if not prepared_hobbies:
            return []

        # Build corpus: user profile at index 0, followed by hobby texts
        all_docs = [user_profile_text] + hobby_texts

        try:
            tfidf_matrix = self.vectorizer.fit_transform(all_docs)
        except ValueError:
            # Catch unusable vocabulary (e.g. empty vocabulary / only stop words)
            return []

        if tfidf_matrix.shape[1] == 0:
            return []

        user_vector = tfidf_matrix[0:1]
        hobby_vectors = tfidf_matrix[1:]

        raw_scores = cosine_similarity(user_vector, hobby_vectors).flatten()
        # Replace NaN with 0.0 in case of zero norm vectors
        scores = np.nan_to_num(raw_scores, nan=0.0)

        ranked: List[Dict[str, Any]] = []
        for idx, score in enumerate(scores):
            bounded_score = max(0.0, min(1.0, round(float(score), 4)))
            h = prepared_hobbies[idx]
            ranked.append(
                {
                    "hobbyId": h["hobbyId"],
                    "name": h.get("name", ""),
                    "score": bounded_score,
                    "description": h.get("description"),
                    "tags": h.get("tags") if isinstance(h.get("tags"), list) else [],
                }
            )

        # Sort descending by match score; stable tie-break by hobbyId
        ranked.sort(key=lambda x: (-x["score"], x["hobbyId"]))
        return ranked
