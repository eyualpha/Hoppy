# 🐇 Hoppy — Event & Hobby Discovery Platform

> A microservice-based backend platform where users discover hobbies, join local events, and connect with like-minded people.

---

## 📌 Why This Project?

| Goal                      | How Hoppy Delivers                                                         |
| ------------------------- | -------------------------------------------------------------------------- |
| **Learn Microservices**   | 7 independently deployable services covering every core pattern            |
| **Portfolio Impact**      | Solves a real-world problem; demonstrates system design maturity           |
| **Polyglot Architecture** | Mix of TypeScript and Python services — shows language flexibility         |
| **Production Patterns**   | API Gateway, event-driven messaging, circuit breakers, distributed tracing |

---

## 🏗️ Architecture Overview

```mermaid
flowchart TD
    Client["Client Applications (Web / Mobile / CLI - REST)"]
    GW["API Gateway\n(TypeScript / Express :3000)\n• JWT Validation • Rate Limiting\n• Correlation & Tracing • Fallback"]

    Client -->|HTTPS / REST| GW

    GW --> US["User Service (:4001)\n(TypeScript + PostgreSQL)"]
    GW --> HS["Hobby Service (:4002)\n(TypeScript + MongoDB)"]
    GW --> ES["Event Service (:4003)\n(TypeScript + PostgreSQL)"]
    GW --> MS["Matching Service (:4005)\n(Python / FastAPI + Redis)"]
    GW --> NS["Notification Service (:4004)\n(TypeScript + MongoDB)"]
    GW --> RS["Review Service (:4006)\n(TypeScript + MongoDB)"]

    ES -.->|event.created\nevent.cancelled| MQ["RabbitMQ Broker (:5672)\nExchange: hoppy_topic_exchange\nDLX: hoppy_dlx"]
    US -.->|user.registered\nuser.updated| MQ
    RS -.->|review.created| MQ

    MQ -.->|event.*| NS
    MQ -.->|user.*, hobby.*| MS
    MQ -.->|review.created| ES
    MQ -.->|review.created| HS

    GW --> CacheR["Redis Cache (:6379)\n(Rate Limits & Fallback)"]
    MS --> CacheR

    subgraph Observability
        Prom["Prometheus (:9090)"]
        Graf["Grafana (:3001)"]
        Jaeg["Jaeger Tracing (:16686)"]
    end

    GW --> Prom
    US --> Prom
    HS --> Prom
    ES --> Prom
    NS --> Prom
    MS --> Prom
    RS --> Prom
    Prom --> Graf
    GW --> Jaeg
    US --> Jaeg
    HS --> Jaeg
    ES --> Jaeg
    NS --> Jaeg
    MS --> Jaeg
    RS --> Jaeg
```

---

## 🧩 Microservices Breakdown

### 1. API Gateway

| Aspect           | Detail                                                                         |
| ---------------- | ------------------------------------------------------------------------------ |
| **Role**         | Single entry point — routing, rate limiting, auth verification, load balancing |
| **Tech**         | Kong **or** custom Express.js + `http-proxy-middleware`                        |
| **Key Patterns** | Gateway Aggregation, Rate Limiting, JWT Validation                             |

### 2. User Service

| Aspect           | Detail                                                      |
| ---------------- | ----------------------------------------------------------- |
| **Role**         | Registration, login, profile management, authentication     |
| **Tech**         | Node.js + TypeScript, Express, PostgreSQL, Prisma ORM       |
| **Auth**         | JWT access tokens + refresh tokens, bcrypt password hashing |
| **Key Patterns** | Database-per-service, Token-based auth                      |

### 3. Hobby Service

| Aspect           | Detail                                               |
| ---------------- | ---------------------------------------------------- |
| **Role**         | CRUD for hobbies/categories, tagging, search         |
| **Tech**         | Node.js + TypeScript, Express, MongoDB, Mongoose     |
| **Key Patterns** | Document store for flexible schema, full-text search |

### 4. Event Service

| Aspect           | Detail                                                  |
| ---------------- | ------------------------------------------------------- |
| **Role**         | Create/manage events, RSVP, location-based queries      |
| **Tech**         | Node.js + TypeScript, Express, PostgreSQL, Prisma       |
| **Key Patterns** | Publishes domain events to RabbitMQ, geospatial queries |

### 5. Matching Service

| Aspect           | Detail                                                           |
| ---------------- | ---------------------------------------------------------------- |
| **Role**         | Recommend hobbies/events to users based on preferences & history |
| **Tech**         | Python, FastAPI, Redis (caching scores), scikit-learn            |
| **Key Patterns** | Polyglot microservice, async event consumption, CQRS-lite        |

### 6. Notification Service

| Aspect           | Detail                                                         |
| ---------------- | -------------------------------------------------------------- |
| **Role**         | Send emails, in-app notifications, push notifications          |
| **Tech**         | Node.js + TypeScript, RabbitMQ consumer, SendGrid / Nodemailer |
| **Key Patterns** | Event-driven consumer, retry with dead-letter queue            |

### 7. Review Service

| Aspect           | Detail                                                  |
| ---------------- | ------------------------------------------------------- |
| **Role**         | Ratings & reviews for events and hobbies                |
| **Tech**         | Node.js + TypeScript, Express, MongoDB                  |
| **Key Patterns** | Eventual consistency, aggregated rating sync via events |

---

## 🛠️ Tech Stack

### Core

| Layer              | Technology           | Purpose                                       |
| ------------------ | -------------------- | --------------------------------------------- |
| **Language**       | TypeScript (Node.js) | Primary service language                      |
| **Language**       | Python 3.12+         | Matching service (polyglot demo)              |
| **Framework**      | Express.js           | REST APIs (TypeScript services)               |
| **Framework**      | FastAPI              | REST API (Python matching service)            |
| **SQL Database**   | PostgreSQL 16        | User & Event data (relational)                |
| **NoSQL Database** | MongoDB 7            | Hobby & Review data (document)                |
| **Cache**          | Redis 7              | Session cache, matching scores, rate limiting |
| **Message Broker** | RabbitMQ 3.13        | Async inter-service communication             |
| **ORM**            | Prisma               | TypeScript ↔ PostgreSQL                       |
| **ODM**            | Mongoose             | TypeScript ↔ MongoDB                          |

### Infrastructure

| Layer                | Technology                               | Purpose                                                                                                     |
| -------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Containerization** | Docker                                   | Each service has its own Dockerfile                                                                         |
| **Orchestration**    | Docker Compose (dev) / Kubernetes (prod) | Multi-container management                                                                                  |
| **API Gateway**      | Custom Express.js Gateway                | Routing, JWT validation, rate limiting, fallback ([ADR-003](adr/ADR-003-custom-express-gateway-vs-kong.md)) |
| **CI/CD**            | GitHub Actions                           | Automated testing, building, deployment ([CI Architecture](CI_CD_PIPELINE.md))                              |
| **Port Mapping**     | Standardized 400x Allocation             | Collision-free service ports ([Architecture & Inventory](ARCHITECTURE.md))                                  |
| **API Docs**         | Swagger / OpenAPI 3.0                    | Per-service API documentation                                                                               |

### Observability

| Layer                   | Technology                       | Purpose                                                        |
| ----------------------- | -------------------------------- | -------------------------------------------------------------- |
| **Metrics**             | Prometheus                       | Scrapes request/error rates, durations, breaker gauges (:9090) |
| **Dashboards**          | Grafana                          | Visualizes RED metrics, circuit breaker states per service     |
| **Distributed Tracing** | Jaeger + OpenTelemetry           | End-to-end W3C traceparent context propagation (:16686)        |
| **Logging**             | Winston Structured JSON Logging  | Timestamp, service, level, correlation IDs and trace context   |
| **Health Checks**       | Standardized `/health`, `/ready` | Liveness & readiness probes across all 7 components            |

### Resilience

| Pattern               | Implementation                             |
| --------------------- | ------------------------------------------ |
| **Circuit Breaker**   | `opossum` (Node.js) library                |
| **Retry + Backoff**   | `axios-retry` or custom middleware         |
| **Dead Letter Queue** | RabbitMQ DLX for failed messages           |
| **Bulkhead**          | Separate thread pools per service          |
| **Timeout**           | Per-request timeouts on all outbound calls |

---

## 📂 Project Structure

```
hoppy/
├── services/
│   ├── api-gateway/          # Kong config or Express gateway
│   │   ├── src/
│   │   ├── Dockerfile
│   │   └── package.json
│   ├── user-service/         # Auth + Profiles
│   │   ├── src/
│   │   │   ├── controllers/
│   │   │   ├── services/
│   │   │   ├── repositories/
│   │   │   ├── models/
│   │   │   ├── middleware/
│   │   │   ├── events/       # RabbitMQ publishers
│   │   │   ├── routes/
│   │   │   └── index.ts
│   │   ├── prisma/
│   │   │   └── schema.prisma
│   │   ├── tests/
│   │   ├── Dockerfile
│   │   └── package.json
│   ├── hobby-service/        # Hobbies & categories
│   ├── event-service/        # Events & RSVPs
│   ├── matching-service/     # Python + FastAPI
│   │   ├── app/
│   │   │   ├── main.py
│   │   │   ├── routers/
│   │   │   ├── services/
│   │   │   └── consumers/    # RabbitMQ consumers
│   │   ├── requirements.txt
│   │   └── Dockerfile
│   ├── notification-service/ # Email & push
│   └── review-service/       # Ratings & reviews
├── shared/
│   ├── proto/                # Shared protobuf (if using gRPC)
│   ├── events/               # Event schema contracts (JSON Schema)
│   └── utils/                # Shared TypeScript utilities
├── infra/
│   ├── docker-compose.yml    # Full local stack
│   ├── docker-compose.dev.yml
│   ├── k8s/                  # Kubernetes manifests (advanced)
│   │   ├── deployments/
│   │   ├── services/
│   │   └── ingress/
│   └── monitoring/
│       ├── prometheus.yml
│       └── grafana/
├── .github/
│   └── workflows/
│       ├── ci.yml            # Test & lint on PR
│       └── cd.yml            # Build & deploy on merge
├── docs/
│   ├── architecture.md
│   ├── api-contracts.md
│   └── adr/                  # Architecture Decision Records
├── README.md
└── .env.example
```

---

## 🗓️ Implementation Plan

### Phase 1 — Foundation (Weeks 1–2)

> _Goal: Get the skeleton running with Docker_

- [ ] Initialize monorepo structure
- [ ] Set up Docker Compose with PostgreSQL, MongoDB, Redis, RabbitMQ
- [ ] Create **User Service** — registration, login, JWT auth
- [ ] Create **API Gateway** — route `/api/users/*` to User Service
- [ ] Write first integration test (register → login → get profile)
- [ ] Add Swagger docs to User Service
- [ ] Set up GitHub repo with CI (lint + test on PR)

> [!TIP]
> Start with just User Service + API Gateway. Get a full request flowing before adding more services.

### Phase 2 — Core Services (Weeks 3–4)

> _Goal: Build the domain logic across multiple services_

- [ ] Create **Hobby Service** (MongoDB) — CRUD hobbies, categories, tags
- [ ] Create **Event Service** (PostgreSQL) — CRUD events, RSVP, location
- [ ] Implement inter-service sync communication (Event Service calls User Service to validate organizer)
- [ ] Add shared event contracts (`user.registered`, `event.created`)
- [ ] Publish domain events to RabbitMQ from User & Event services
- [ ] Add Swagger docs to all new services

### Phase 3 — Async & Intelligence (Weeks 5–6)

> _Goal: Event-driven patterns and the polyglot service_

- [x] Create **Notification Service** — consume `user.registered` (HTML welcome email + in-app) and `event.cancelled` (notify active RSVP holders & organizer; note: reconciled `event.created` RSVP email discrepancy to cancellation/matching alerts)
- [x] Set up Dead Letter Queue for failed notifications (isolated retries with `hoppy_dlx`)
- [x] Create **Matching Service** (Python/FastAPI) — consume `user.registered`, build preference profile
- [x] Implement recommendation endpoint: `GET /api/recommendations/:userId`
- [x] Create **Review Service** — ratings, aggregate scores, publish `review.created`
- [x] Wire Review Service events → Event Service (update avg rating)

### Phase 4 — Resilience & Observability (Weeks 7–8)

> _Goal: Production-grade patterns_

- [x] Add circuit breaker (`opossum`) to all inter-service HTTP calls
- [x] Add retry with exponential backoff
- [x] Implement standardized health check endpoints (`/health` liveness, `/health/ready` readiness, with `/ready` alias) across all services with graceful recommendation degradation fallback
- [x] Set up Prometheus metrics collection
- [x] Set up Grafana dashboards (request rate, error rate, latency, circuit breaker states per service)
- [x] Integrate Jaeger distributed tracing via OpenTelemetry with W3C `traceparent` propagation
- [x] Centralize structured JSON logging with OpenTelemetry trace and span ID correlation

### Phase 5 — DevOps & Polish (Weeks 9–10)

> _Goal: Deploy, document, showcase_

- [x] Write Kubernetes manifests (Deployments, Services, Ingress, StatefulSets, HPAs, ConfigMaps, Secrets)
- [x] Set up GitHub Actions CI/CD pipeline (matrix testing, Trivy vulnerability gating, GHCR immutable SHA publishing, automated rollback)
- [x] Write Architecture Decision Records (ADRs 001–006) for key choices
- [x] Create comprehensive repository README with accurate architecture diagram
- [x] Publish reproducible 5-minute demo script and portfolio walkthrough
- [x] Document production deployment runbooks and cloud cluster prerequisites

### Phase 6 — Modern Frontend Application (Weeks 11–12)

> _Goal: Build a high-contrast, modern, and attractive web client connecting to the API Gateway_

- [ ] Initialize Next.js 15 (App Router), TypeScript, Tailwind CSS, and shadcn/ui in `apps/web`
- [ ] Implement strict black & white palette with solid green primary accent (`#16a34a` / `#22c55e`) and **zero gradients**
- [ ] Connect Gateway API client with automatic JWT token & correlation ID injection
- [ ] Build Hobbies directory with hierarchical categories, dynamic tag cloud, and popularity rankings
- [ ] Build Events discovery with interactive MapLibre GL dual-pane map, distance filters, and optimistic RSVPs
- [ ] Integrate Python Matching recommendations ("Recommended For You" TF-IDF feed) and user interest onboarding
- [ ] Implement Notifications center popover with unread counter and Review submission dialogs
- [ ] Complete production build, Docker packaging, and mobile responsiveness audit

---

## 🎓 Microservice Concepts You'll Learn

| Concept                        | Where in Hoppy                                         |
| ------------------------------ | ------------------------------------------------------ |
| **Service Decomposition**      | 7 bounded-context services                             |
| **Database per Service**       | PostgreSQL, MongoDB, Redis — each owned by one service |
| **API Gateway Pattern**        | Custom Express.js gateway for routing, auth & fallback |
| **Synchronous Communication**  | Resilient REST calls between Gateway ↔ Services        |
| **Asynchronous Communication** | RabbitMQ topic exchange & bounded DLQ retries          |
| **Event-Driven Architecture**  | Domain events like `user.registered`, `event.created`  |
| **Polyglot Services**          | TypeScript + Python in the same system                 |
| **Circuit Breaker**            | `opossum` protecting inter-service calls               |
| **Dead Letter Queue**          | RabbitMQ DLX for poison messages                       |
| **Eventual Consistency**       | Review scores async-synced to Event and Hobby Services |
| **CQRS-lite**                  | Matching Service reads denormalized data               |
| **Distributed Tracing**        | Jaeger traces spanning multiple services               |
| **Containerization**           | Multi-stage Dockerfiles per service + Docker Compose   |
| **Container Orchestration**    | Production Kubernetes manifests in `infra/k8s`         |
| **CI/CD**                      | GitHub Actions matrix pipelines + Trivy scan gates     |
| **API Documentation**          | OpenAPI / Swagger per service                          |
| **Health Checks**              | Standardized liveness & readiness probes               |
| **Centralized Logging**        | Correlated JSON logs with trace and span IDs           |
| **Monitoring & Alerting**      | Prometheus + Grafana dashboards                        |

---

## 🚀 Getting Started

### Prerequisites

- Node.js 20+
- Python 3.12+
- Docker & Docker Compose
- Git

### Quick Start

```bash
# Clone the repo
git clone https://github.com/yourusername/hoppy.git
cd hoppy

# Copy environment variables
cp .env.example .env

# Start all services
docker compose up -d

# Verify everything is running
docker compose ps

# API Gateway available at http://localhost:3000
# RabbitMQ Management UI at http://localhost:15672
# Grafana at http://localhost:3001
```

---

## 📚 Recommended Learning Resources

- 📖 [Building Microservices](https://www.oreilly.com/library/view/building-microservices-2nd/9781492034018/) — Sam Newman
- 📖 [Microservices Patterns](https://microservices.io/patterns/) — Chris Richardson
- 🎥 [Microservices with Node.js](https://www.youtube.com/results?search_query=microservices+node.js+tutorial) — YouTube tutorials
- 📖 [The Twelve-Factor App](https://12factor.net/) — Methodology for cloud-native apps
- 📖 [Docker & Kubernetes: The Complete Guide](https://www.udemy.com/course/docker-and-kubernetes-the-complete-guide/) — Stephen Grider

---

## 🏷️ Portfolio Tips

> [!IMPORTANT]
> When presenting this project in your portfolio or interviews, emphasize these points:

1. **System Design** — "I designed a distributed system with 7 microservices, each with its own database"
2. **Trade-offs** — "I chose eventual consistency for review scores because strong consistency would couple services"
3. **Resilience** — "I implemented circuit breakers and dead letter queues to handle partial failures"
4. **Observability** — "I set up distributed tracing to debug requests spanning multiple services"
5. **DevOps** — "I containerized all services and wrote Kubernetes manifests for production deployment"

---

> Built with ☕ and curiosity. Happy hopping! 🐇
