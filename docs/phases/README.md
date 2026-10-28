# 🚀 Hoppy — Phase-by-Phase Implementation Roadmap

This directory contains the detailed engineering specifications, schemas, complete code examples, and step-by-step guides for building the **Hoppy** microservice platform from scratch.

---

## 📑 Phase Index

| Phase | Title | Focus & Core Milestones | Guide Link |
|---|---|---|---|
| **Phase 1** | **Foundation** *(Weeks 1–2)* | Monorepo scaffolding, Docker Compose infra (Postgres, Mongo, Redis, RabbitMQ), **User Service** (JWT Auth, Prisma, Zod), custom **API Gateway**, integration testing | [Phase 1 Guide](./phase-1-foundation.md) |
| **Phase 2** | **Core Services** *(Weeks 3–4)* | Polyglot persistence, **Hobby Service** (MongoDB/Mongoose + full-text search), **Event Service** (Postgres/Prisma + geospatial queries), internal service-to-service auth, shared event contracts & RabbitMQ bus | [Phase 2 Guide](./phase-2-core-services.md) |
| **Phase 3** | **Async & Intelligence** *(Weeks 5–6)* | Event-driven consumers, **Notification Service** with Dead Letter Queue (DLQ), Polyglot **Matching Service** (Python, FastAPI, scikit-learn TF-IDF, Redis), **Review Service** with eventual consistency sync | [Phase 3 Guide](./phase-3-async-intelligence.md) |
| **Phase 4** | **Resilience & Observability** *(Weeks 7–8)* | Production hardening: `opossum` **Circuit Breaker**, exponential backoff retries, standardized deep `/health` & `/health/ready` probes, **Prometheus** metrics, **Grafana** dashboards, **Jaeger** distributed tracing, Winston structured correlated logging | [Phase 4 Guide](./phase-4-resilience-observability.md) |
| **Phase 5** | **DevOps & Polish** *(Weeks 9–10)* | Production multi-stage Dockerfiles, **Kubernetes manifests** (Deployments, Services, Ingress, HPA), **GitHub Actions CI/CD** (parallel test matrix & GHCR push), formal **Architecture Decision Records (ADRs)**, portfolio interview presentation guide | [Phase 5 Guide](./phase-5-devops-polish.md) |

---

## 🗺️ How to Approach Implementation

1. **Step-by-Step Evolution**: Complete each phase before moving to the next. Do not build all services at once.
2. **Verify Early**: Each phase guide contains a **Verification Checklist** with exact `curl` commands and docker healthchecks.
3. **Reference Root Specs**: Refer to [PROJECT.md](../../PROJECT.md) for overall architecture diagrams and system philosophy.

