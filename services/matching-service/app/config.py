import os

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    environment: str = os.getenv("ENVIRONMENT", "development")
    port: int = int(os.getenv("PORT", "4005"))
    redis_url: str = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    rabbitmq_url: str = os.getenv(
        "RABBITMQ_URL", "amqp://hoppy_rabbit:hoppy_rabbit_secret@localhost:5672"
    )
    hobby_service_url: str = os.getenv("HOBBY_SERVICE_URL", "http://localhost:4002")
    user_service_url: str = os.getenv("USER_SERVICE_URL", "http://localhost:4001")
    internal_service_key: str = os.getenv(
        "INTERNAL_SERVICE_KEY", "your-internal-service-key-change-in-production"
    )
    cache_ttl_seconds: int = 3600  # 3600s TTL per REQ-MATCH-003 and issue AC


settings = Settings()
