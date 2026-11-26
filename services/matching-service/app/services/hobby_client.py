import logging
from typing import Any, Dict, List, Optional

import httpx

from app.config import settings

logger = logging.getLogger(__name__)


class HobbyClient:
    def __init__(self, base_url: Optional[str] = None) -> None:
        self.base_url = (base_url or settings.hobby_service_url).rstrip("/")

    async def get_hobbies(self, limit: int = 50) -> List[Dict[str, Any]]:
        """Fetch active hobbies catalog from Hobby Service."""
        bounded_limit = min(max(limit, 1), 50)
        url = f"{self.base_url}/api/hobbies?limit={bounded_limit}"
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(url)
                if response.status_code != 200:
                    logger.warning(
                        "Hobby service returned status %s: %s",
                        response.status_code,
                        response.text,
                    )
                    return []

                payload = response.json()
                if isinstance(payload, dict):
                    data = payload.get("data", [])
                    if isinstance(data, list):
                        return data
                    if isinstance(data, dict) and "hobbies" in data:
                        return data["hobbies"]
                elif isinstance(payload, list):
                    return payload
                return []
        except Exception as e:
            logger.warning("Failed to fetch hobbies from %s: %s", url, e)
            return []
