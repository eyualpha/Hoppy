# 🌐 Hoppy Platform — Collision-Free Port Mapping Architecture

This document records the official, standardized port mapping across all microservices, databases, brokers, and observability components.

---

## 📌 Conflict Resolution Summary

- **The Problem**: In initial Phase 1 foundation notes, User Service was assigned port `3001`. However, in the System Requirements Specification (SRS §2.2) and Phase 4 Observability specifications, Grafana is assigned port `3001`, and all domain microservices are organized into the `400x` block (`4001`–`4006`).
- **The Solution**: User Service is standardized on port **`4001`** (both internally and on the host). Port **`3001`** is reserved for the Grafana observability dashboard. Port **`3000`** remains the sole ingress entry point for the API Gateway.

---

## 📊 Complete System Port Allocation

| Component | Host Port | Container Port | Protocol | Category | Purpose |
|---|---|---|---|---|---|
| **API Gateway** | `3000` | `3000` | HTTP | Ingress / Edge | Central public reverse proxy & JWT gateway validation |
| **Grafana** | `3001` | `3000` | HTTP | Observability | Metrics visualization dashboards (Phase 4) |
| **User Service** | `4001` | `4001` | HTTP | Microservice | Identity, JWT issuance, profile management |
| **Hobby Service** | `4002` | `4002` | HTTP | Microservice | Hobbies catalog, categories, taxonomy |
| **Event Service** | `4003` | `4003` | HTTP | Microservice | Events, RSVP transactional locking, geospatial queries |
| **Notification Service** | `4004` | `4004` | HTTP | Microservice | Asynchronous notifications & emails |
| **Matching Service** | `4005` | `4005` | HTTP | Microservice | Python/FastAPI recommendations & TF-IDF vectors |
| **Review Service** | `4006` | `4006` | HTTP | Microservice | Event/hobby reviews & eventual consistency sync |
| **PostgreSQL** | `5432` | `5432` | TCP | Persistence | Relational database (User & Event data) |
| **MongoDB** | `27017` | `27017` | TCP | Persistence | Document store (Hobby, Notification, Review data) |
| **Redis** | `6379` | `6379` | TCP | Cache | Cache, recommendation scores & rate limiting |
| **RabbitMQ AMQP** | `5672` | `5672` | TCP | Message Broker | AMQP message choreography bus |
| **RabbitMQ Management** | `15672` | `15672` | HTTP | Management UI | RabbitMQ web administration console |
| **Prometheus** | `9090` | `9090` | HTTP | Observability | Metrics scraping and timeseries storage (Phase 4) |
| **Jaeger UI** | `16686` | `16686` | HTTP | Observability | Distributed tracing web interface (Phase 4) |
| **Jaeger OTLP gRPC** | `4317` | `4317` | gRPC | Telemetry | OpenTelemetry gRPC span receiver (Phase 4) |
| **Jaeger OTLP HTTP** | `4318` | `4318` | HTTP | Telemetry | OpenTelemetry HTTP span receiver (Phase 4) |

---

## 🔒 Internal DNS Resolution (Docker Network)

Within the internal `hoppy-network`, services communicate directly using container hostnames without needing host ports:
- `http://user-service:4001`
- `http://api-gateway:3000`
- `postgresql://postgres:5432`
- `mongodb://mongodb:27017`
- `redis://redis:6379`
- `amqp://rabbitmq:5672`

