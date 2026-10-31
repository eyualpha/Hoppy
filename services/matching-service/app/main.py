import os
from typing import Any, Dict

from fastapi import FastAPI

app = FastAPI(
    title="Hoppy Matching Service",
    version="1.0.0",
    description="Vector similarity and recommendation microservice for Hoppy",
)


@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "status": "healthy",
        "service": "matching-service",
        "environment": os.getenv("ENVIRONMENT", "development"),
    }

