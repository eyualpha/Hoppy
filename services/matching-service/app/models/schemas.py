from typing import Dict, List, Optional

from pydantic import BaseModel, Field


class HobbyRecommendation(BaseModel):
    hobbyId: str = Field(..., description="Stable identifier for the hobby")
    name: str = Field(..., description="Name of the hobby")
    score: float = Field(
        ...,
        ge=0.0,
        le=1.0,
        description="Cosine similarity score bounded between 0.0 and 1.0",
    )
    description: Optional[str] = Field(default=None, description="Hobby description")
    tags: List[str] = Field(default_factory=list, description="Associated hobby tags")


class RecommendationResponse(BaseModel):
    userId: str = Field(
        ..., description="User ID for whom recommendations were computed"
    )
    recommendations: List[HobbyRecommendation] = Field(
        ..., description="Top ranked recommendations"
    )
    cached: bool = Field(
        ..., description="Indicates whether result was served from Redis cache"
    )


class UserInterestsUpdate(BaseModel):
    interests: List[str] = Field(..., description="List of user interest tags")


class HealthResponse(BaseModel):
    status: str
    service: str
    environment: Optional[str] = None
    redis: Optional[str] = None
    rabbitmq: Optional[str] = None
    checks: Optional[Dict[str, str]] = None
    timestamp: Optional[str] = None
    uptime: Optional[float] = None
