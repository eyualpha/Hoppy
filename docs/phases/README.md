# 🚀 Hoppy — Phase-by-Phase Implementation Roadmap

This directory contains the detailed engineering specifications, schemas, complete code examples, and step-by-step guides for building the **Hoppy** microservice platform from scratch.

---

## 📑 Phase Index

| Phase       | Title                                        | Focus & Core Milestones                                                                                                                                                                                                                                           | Guide Link                                             |
| ----------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **Phase 1** | **Foundation** _(Weeks 1–2)_                 | Monorepo scaffolding, Docker Compose infra (Postgres, Mongo, Redis, RabbitMQ), **User Service** (JWT Auth, Prisma, Zod), custom **API Gateway**, integration testing                                                                                              | [Phase 1 Guide](./phase-1-foundation.md)               |
| **Phase 2** | **Core Services** _(Weeks 3–4)_              | Polyglot persistence, **Hobby Service** (MongoDB/Mongoose + full-text search), **Event Service** (Postgres/Prisma + geospatial queries), internal service-to-service auth, shared event contracts & RabbitMQ bus                                                  | [Phase 2 Guide](./phase-2-core-services.md)            |
| **Phase 3** | **Async & Intelligence** _(Weeks 5–6)_       | Event-driven consumers, **Notification Service** with Dead Letter Queue (DLQ), Polyglot **Matching Service** (Python, FastAPI, scikit-learn TF-IDF, Redis), **Review Service** with eventual consistency sync                                                     | [Phase 3 Guide](./phase-3-async-intelligence.md)       |
| **Phase 4** | **Resilience & Observability** _(Weeks 7–8)_ | Production hardening: `opossum` **Circuit Breaker**, exponential backoff retries, standardized deep `/health` & `/health/ready` probes, **Prometheus** metrics, **Grafana** dashboards, **Jaeger** distributed tracing, Winston structured correlated logging     | [Phase 4 Guide](./phase-4-resilience-observability.md) |
| **Phase 5** | **DevOps & Polish** _(Weeks 9–10)_           | Production multi-stage Dockerfiles, **Kubernetes manifests** (Deployments, Services, Ingress, HPA), **GitHub Actions CI/CD** (parallel test matrix & GHCR push), formal **Architecture Decision Records (ADRs)**, portfolio interview presentation guide          | [Phase 5 Guide](./phase-5-devops-polish.md)            |
| **Phase 6** | **Frontend Application** _(Weeks 11–12)_     | Modern, attractive web client (**Next.js 15 App Router**, **TypeScript**, **Tailwind CSS**, **shadcn/ui**). High-contrast monochromatic black & white theme with solid green primary accent, **zero gradients**, interactive geospatial map, and optimistic RSVPs | [Phase 6 Guide](./phase-6-frontend-application.md)     |

---

## 🗺️ How to Approach Implementation

1. **Step-by-Step Evolution**: Complete each phase before moving to the next. Do not build all services at once.
2. **Verify Early**: Each phase guide contains a **Verification Checklist** with exact `curl` commands and docker healthchecks.
3. **Reference Root Specs**: Refer to [PROJECT.md](../PROJECT.md) for overall architecture diagrams and system philosophy.

---

## 📚 Key Architectural Documents

- 🌐 [PORT_MAPPING.md](../PORT_MAPPING.md) — Standardized collision-free port mapping across services, databases, and monitoring.
- 🚀 [CI_CD_PIPELINE.md](../CI_CD_PIPELINE.md) — Polyglot CI pipeline architecture (TypeScript, Python, Docker Compose, and Status Gate).
