# 🎪 Hoppy — Event & Hobby Discovery Microservices Platform

[![CI](https://github.com/eyualpha/hoppy/actions/workflows/ci.yml/badge.svg)](https://github.com/eyualpha/hoppy/actions/workflows/ci.yml)
[![Security Scan](https://github.com/eyualpha/hoppy/actions/workflows/security-scan.yml/badge.svg)](https://github.com/eyualpha/hoppy/actions/workflows/security-scan.yml)
[![Kubernetes 1.28+](https://img.shields.io/badge/Kubernetes-1.28+-326CE5?logo=kubernetes&logoColor=white)](https://kubernetes.io/)
[![Node.js 20+](https://img.shields.io/badge/Node.js-20+-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Python 3.12+](https://img.shields.io/badge/Python-3.12+-3776AB?logo=python&logoColor=white)](https://python.org/)
[![Docker Multi-Stage](https://img.shields.io/badge/Docker-Multi--Stage-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> **Hoppy** is an enterprise-grade, polyglot microservices platform designed for real-time hobby and local event discovery. Engineered around **domain-driven design (DDD)**, **database-per-service isolation**, **asynchronous event choreography**, and **multi-tier resilience**, Hoppy demonstrates production-ready patterns for distributed systems, containerization, observability, and Kubernetes orchestration.

---

## 📑 Table of Contents

- [Architectural Overview](#-architectural-overview)
- [Seven-Component Service Catalog](#-seven-component-service-catalog)
- [Collision-Free Network Allocation](#-collision-free-network-allocation)
- [Quickstart with Docker Compose](#-quickstart-with-docker-compose)
- [Local Development Workflow](#-local-development-workflow)
- [Kubernetes Production Deployment](#-kubernetes-production-deployment)
- [Observability & Monitoring](#-observability--monitoring)
- [Resilience & Fault Tolerance](#-resilience--fault-tolerance)
- [Verified Performance Benchmarks](#-verified-performance-benchmarks)
- [Architecture Decision Records (ADRs)](#-architecture-decision-records-adrs)
- [Interactive Demo & Portfolio Walkthrough](#-interactive-demo--portfolio-walkthrough)
- [Modern Web Client (Phase 6)](#-modern-web-client-phase-6)
- [Security & Release Governance](#-security--release-governance)

---

## 🏛️ Architectural Overview

Hoppy adopts a **decentralized, event-driven microservices architecture** where each service owns its data model, schema migrations, and business invariants:

```mermaid
flowchart TD
    Client["Client / External Traffic"] -->|HTTPS / Port 443| Ingress["NGINX Ingress Controller\n(cert-manager TLS, Rate Limiting)"]
    Ingress -->|HTTP / Port 3000| Gateway["API Gateway (Express / Node 20)\nAuth, Rate Limit, Circuit Breakers, Correlation IDs"]

    subgraph DomainMicroservices["Domain Microservices"]
        Gateway -->|HTTP :4001| UserSvc["User Service (Node 20 / Prisma)\nIdentity & Interest Profiles"]
        Gateway -->|HTTP :4002| HobbySvc["Hobby Service (Node 20 / Mongoose)\nTaxonomy & Tag Catalogs"]
        Gateway -->|HTTP :4003| EventSvc["Event Service (Node 20 / Prisma)\nACID RSVPs & Geospatial Queries"]
        Gateway -->|HTTP :4004| NotifSvc["Notification Service (Node 20 / Mongoose)\nAsynchronous Alerts & Emails"]
        Gateway -->|HTTP :4005| MatchSvc["Matching Service (Python 3.12 / FastAPI)\nTF-IDF Recommendations & Cosine Sim"]
        Gateway -->|HTTP :4006| ReviewSvc["Review Service (Node 20 / Mongoose)\nRatings & Statistical Aggregation"]
    end

    subgraph PolyglotPersistence["Polyglot Persistence Layer"]
        UserSvc -->|SQL| PostgresUser[("PostgreSQL\nhoppy_users")]
        EventSvc -->|SQL| PostgresEvent[("PostgreSQL\nhoppy_events")]
        HobbySvc -->|BSON| MongoHobby[("MongoDB\nhoppy_hobbies")]
        ReviewSvc -->|BSON| MongoReview[("MongoDB\nhoppy_reviews")]
        NotifSvc -->|BSON| MongoNotif[("MongoDB\nhoppy_notifications")]
        MatchSvc -->|RESP| RedisStore[("Redis 7\nVector Cache & Scores")]
        Gateway -->|RESP| RedisGateway[("Redis 7\nRate Limits & Gateway Cache")]
    end

    subgraph EventChoreography["Asynchronous Event Bus"]
        UserSvc -.->|user.registered\nuser.updated| RabbitMQ["RabbitMQ Topic Exchange\n(hoppy_topic_exchange)"]
        EventSvc -.->|event.created\nevent.cancelled| RabbitMQ
        ReviewSvc -.->|review.created| RabbitMQ
        RabbitMQ -->|AMQP 0-9-1| NotifSvc
        RabbitMQ -->|AMQP 0-9-1| MatchSvc
        RabbitMQ -->|AMQP 0-9-1| EventSvc
        RabbitMQ -->|AMQP 0-9-1| HobbySvc
        RabbitMQ -.->|Retries Exhausted| DLQ["Dead-Letter Exchange\n(hoppy_dlx -> dead_letter_q)"]
    end

    subgraph ObservabilityStack["Observability & Telemetry"]
        DomainMicroservices -.->|OTLP Traces| Jaeger["Jaeger Tracing (:16686)\nW3C traceparent Propagation"]
        DomainMicroservices -.->|Prometheus Metrics| Prometheus["Prometheus (:9090)\n/metrics Scrape Targets"]
        Prometheus --> Grafana["Grafana Dashboards (:3001)\nGolden Signals & Breaker Gauges"]
    end

    classDef edge fill:#e1f5fe,stroke:#0288d1,stroke-width:2px;
    classDef svc fill:#e8f5e9,stroke:#388e3c,stroke-width:2px;
    classDef db fill:#fff3e0,stroke:#f57c00,stroke-width:2px;
    classDef bus fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px;
    classDef obs fill:#ede7f6,stroke:#512da8,stroke-width:2px;

    class Client,Ingress,Gateway edge;
    class UserSvc,HobbySvc,EventSvc,NotifSvc,MatchSvc,ReviewSvc svc;
    class PostgresUser,PostgresEvent,MongoHobby,MongoReview,MongoNotif,RedisStore,RedisGateway db;
    class RabbitMQ,DLQ bus;
    class Jaeger,Prometheus,Grafana obs;
```

---

## 📦 Seven-Component Service Catalog

Every component is intentionally assigned domain boundaries, persistence mechanisms, and health contracts per the approved SRS baseline:

| #     | Service Name                                                                     | Runtime & Framework               | Persistence Engine              | Domain Responsibilities                                                                                    | Probes & Metrics                       | Port   |
| ----- | -------------------------------------------------------------------------------- | --------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------ |
| **1** | **[API Gateway](file:///home/eyu/Hoppy/services/api-gateway)**                   | Node.js 20 / Express 4 / TS       | Redis (Cache & Limits)          | Edge routing, JWT validation, rate limiting, correlation ID injection, circuit breaker fallbacks           | `/health`, `/health/ready`, `/metrics` | `3000` |
| **2** | **[User Service](file:///home/eyu/Hoppy/services/user-service)**                 | Node.js 20 / Express 4 / Prisma   | PostgreSQL (`hoppy_users`)      | Identity management, bcrypt credential hashing, user interest affinity profiles, transactional outbox      | `/health`, `/health/ready`, `/metrics` | `4001` |
| **3** | **[Hobby Service](file:///home/eyu/Hoppy/services/hobby-service)**               | Node.js 20 / Express 4 / Mongoose | MongoDB (`hoppy_hobbies`)       | Hierarchical hobby taxonomies, dynamic tag queries, category cataloging, rating cache                      | `/health`, `/health/ready`, `/metrics` | `4002` |
| **4** | **[Event Service](file:///home/eyu/Hoppy/services/event-service)**               | Node.js 20 / Express 4 / Prisma   | PostgreSQL (`hoppy_events`)     | Event lifecycle, ACID RSVP ceiling enforcement (`maxAttendees`), composite B-tree geospatial filtering     | `/health`, `/health/ready`, `/metrics` | `4003` |
| **5** | **[Notification Service](file:///home/eyu/Hoppy/services/notification-service)** | Node.js 20 / Express 4 / Mongoose | MongoDB (`hoppy_notifications`) | Asynchronous event consumers, welcome/cancellation emails (Nodemailer), in-app alerts, bounded retries     | `/health`, `/health/ready`, `/metrics` | `4004` |
| **6** | **[Matching Service](file:///home/eyu/Hoppy/services/matching-service)**         | Python 3.12 / FastAPI             | Redis (Vector Cache & Scores)   | TF-IDF recommendation engine (scikit-learn), cosine similarity scoring, async profile sync, cache eviction | `/health`, `/health/ready`, `/metrics` | `4005` |
| **7** | **[Review Service](file:///home/eyu/Hoppy/services/review-service)**             | Node.js 20 / Express 4 / Mongoose | MongoDB (`hoppy_reviews`)       | Event/Hobby reviews, Bayesian & running mean rating aggregation, transactional outbox publishing           | `/health`, `/health/ready`, `/metrics` | `4006` |

> Detailed technical specifications, data contracts, and routing schemas are documented in [docs/ARCHITECTURE.md](file:///home/eyu/Hoppy/docs/ARCHITECTURE.md).

---

## 🔌 Collision-Free Network Allocation

All host, container, and Kubernetes Service ports are strictly segregated to eliminate runtime conflicts:

| Target Component              | Internal Port   | Host / Container Port | Purpose & Protocol                                                       |
| ----------------------------- | --------------- | --------------------- | ------------------------------------------------------------------------ |
| **API Gateway**               | `3000`          | `3000`                | Public REST entry point, reverse proxy, OpenAPI docs                     |
| **Grafana**                   | `3000`          | `3001`                | Observability dashboards & metrics visualization                         |
| **User Service**              | `4001`          | `4001`                | Identity & user profile REST API                                         |
| **Hobby Service**             | `4002`          | `4002`                | Hobby catalog & category REST API                                        |
| **Event Service**             | `4003`          | `4003`                | Events, RSVPs, and geospatial REST API                                   |
| **Notification Service**      | `4004`          | `4004`                | Notifications REST API & DLQ replay endpoint                             |
| **Matching Service**          | `4005`          | `4005`                | Python recommendation FastAPI REST endpoint                              |
| **Review Service**            | `4006`          | `4006`                | Reviews & rating statistics REST API                                     |
| **PostgreSQL**                | `5432`          | `5432`                | Relational storage (`hoppy_users`, `hoppy_events`)                       |
| **MongoDB**                   | `27017`         | `27017`               | Document store (`hoppy_hobbies`, `hoppy_reviews`, `hoppy_notifications`) |
| **Redis**                     | `6379`          | `6379`                | Distributed caching, session rate limiting, recommendation vectors       |
| **RabbitMQ AMQP**             | `5672`          | `5672`                | Asynchronous message broker (AMQP 0-9-1)                                 |
| **RabbitMQ Management**       | `15672`         | `15672`               | RabbitMQ Web Admin & monitoring dashboard                                |
| **Prometheus**                | `9090`          | `9090`                | Time-series metrics collection & PromQL engine                           |
| **Jaeger UI**                 | `16686`         | `16686`               | Distributed trace query and visualization UI                             |
| **Jaeger OTLP (gRPC / HTTP)** | `4317` / `4318` | `4317` / `4318`       | OpenTelemetry protocol trace ingestion endpoints                         |

---

## 🚀 Quickstart with Docker Compose

Get the entire 7-service microservice ecosystem, backing datastores, and observability stack running locally with a single command:

### 1. Prerequisites

- [Docker Engine](https://docs.docker.com/engine/install/) 24.0+ and [Docker Compose](https://docs.docker.com/compose/) v2
- Node.js 20+ and npm 10+ (for local CLI tooling)
- Python 3.12+ (for local matching service scripts)

### 2. Environment Configuration

Copy the provided environment template to initialize secure local credentials:

```bash
cp .env.example .env
```

### 3. Start the Ecosystem

Launch all containers in detached mode:

```bash
npm run docker:up
# Or directly via Docker Compose:
docker compose up -d
```

### 4. Verify System Health

Execute readiness probes against all running microservices:

```bash
# API Gateway Readiness
curl -s http://localhost:3000/health/ready | jq .

# Check All Core Services
for port in 3000 4001 4002 4003 4004 4005 4006; do
  echo -n "Port $port: "
  curl -s -o /dev/null -w "%{http_code}\n" http://localhost:$port/health/ready
done
```

### 5. Access Interactive Web Interfaces

- **API Gateway Docs**: [http://localhost:3000/api-docs](http://localhost:3000/api-docs)
- **Grafana Dashboards**: [http://localhost:3001](http://localhost:3001) (`admin` / `admin`)
- **Prometheus UI**: [http://localhost:9090](http://localhost:9090)
- **Jaeger Distributed Tracing**: [http://localhost:16686](http://localhost:16686)
- **RabbitMQ Management**: [http://localhost:15672](http://localhost:15672) (`guest` / `guest`)

---

## 💻 Local Development Workflow

The repository is structured as an npm workspaces monorepo containing all TypeScript services and shared contracts, alongside an isolated Python workspace for the Matching Service.

### Workspace Architecture

```
Hoppy/
├── shared/                       # Shared TS package (@hoppy/shared): logging, tracing, metrics, contracts
├── services/
│   ├── api-gateway/              # Express API Gateway, proxy routing, circuit breaker
│   ├── user-service/             # Express + Prisma (PostgreSQL hoppy_users)
│   ├── hobby-service/            # Express + Mongoose (MongoDB hoppy_hobbies)
│   ├── event-service/            # Express + Prisma (PostgreSQL hoppy_events)
│   ├── notification-service/     # Express + Mongoose (MongoDB hoppy_notifications)
│   ├── matching-service/         # Python 3.12 + FastAPI + scikit-learn (Redis)
│   └── review-service/           # Express + Mongoose (MongoDB hoppy_reviews)
├── infra/
│   ├── k8s/                      # Production Kubernetes declarative manifests
│   ├── docker/                   # Docker entrypoints and database seeders
│   └── prometheus/               # Prometheus configuration and alert rules
├── docs/                         # Architecture, ADRs, benchmarks, portfolio guides
└── scripts/                      # Validation, benchmark, and deployment tooling
```

### Common Development Commands

```bash
# Install dependencies across all npm workspaces
npm run install:all

# Build shared contracts and all TypeScript microservices
npm run build

# Run linting across all TypeScript packages
npm run lint

# Format code verification
npm run format:check

# Run test suites across all workspaces
npm run test

# Run Python Matching Service unit & coverage tests
cd services/matching-service
pytest tests/ --cov=app --cov-fail-under=75
cd ../..
```

---

## ☸️ Kubernetes Production Deployment

Hoppy includes declarative Kubernetes manifests in `infra/k8s` configured for production clusters (EKS, GKE, AKS, or local K3s/Minikube):

### Kubernetes Architecture Highlights

- **Dedicated Namespace**: All application resources reside in `hoppy-prod`.
- **Decoupled Configurations**: Environment variables in ConfigMaps (`app-config`), credentials in Secrets (`app-secrets`).
- **Persistent Backing Stores**: StatefulSets with `volumeClaimTemplates` for PostgreSQL, MongoDB, Redis, and RabbitMQ.
- **High-Availability Deployments**: Zero-downtime rolling updates (`maxUnavailable: 0`, `maxSurge: 1`), liveness/readiness probes, and resource requests/limits.
- **Horizontal Pod Autoscaling (HPA)**:
  - `event-service`: Scales from 2 to 10 replicas based on 70% target CPU utilization.
  - `user-service`: Scales from 2 to 6 replicas based on 75% target CPU utilization.
- **NGINX Ingress & TLS**: Production Ingress controller with TLS termination via cert-manager, SSL redirect, and rate limiting annotations.

### Validation & Deployment Automation

```bash
# 1. Statically validate all K8s manifests for syntax, probes, and labels
python3 scripts/validate-k8s-manifests.py

# 2. Dry-run deployment execution
./scripts/deploy-k8s.sh --dry-run

# 3. Deploy immutable image release to Kubernetes
./scripts/deploy-k8s.sh --tag <git-commit-sha> --namespace hoppy-prod
```

> For migration strategies, secret provisioning, and cluster prerequisite guides, refer to [ADR-004](file:///home/eyu/Hoppy/docs/adr/ADR-004-kubernetes-storage-and-secret-management.md), [ADR-005](file:///home/eyu/Hoppy/docs/adr/ADR-005-kubernetes-workloads-ingress-and-autoscaling.md), and [ADR-006](file:///home/eyu/Hoppy/docs/adr/ADR-006-immutable-releases-vulnerability-scanning-and-rollback.md).

---

## 📈 Observability & Monitoring

Hoppy integrates end-to-end distributed telemetry based on the **Three Pillars of Observability**:

### 1. Distributed Tracing (OpenTelemetry + Jaeger)

- Every incoming HTTP request at the API Gateway is stamped with a W3C standard `traceparent` header and an `x-correlation-id`.
- Context propagates transparently across synchronous HTTP calls and asynchronous RabbitMQ domain events.
- Inspect complete distributed traces spanning Gateway $\to$ Event Service $\to$ RabbitMQ $\to$ Notification Service in Jaeger at [http://localhost:16686](http://localhost:16686).

### 2. Metrics (Prometheus + PromQL)

- Every microservice exports Prometheus metrics on `GET /metrics`.
- Key metrics tracked:
  - `http_request_duration_seconds_bucket`: L7 latency histograms.
  - `http_requests_total`: Throughput partitioned by method, route, and status code.
  - `circuit_breaker_state`: Real-time circuit breaker status gauge (`0 = CLOSED`, `1 = HALF_OPEN`, `2 = OPEN`).
  - `rabbitmq_events_published_total` & `rabbitmq_events_consumed_total`: Asynchronous event processing velocity.

### 3. Structured Logging (Winston / Python Logging)

- Production logs are emitted as single-line JSON to `stdout`.
- Every log message automatically binds `traceId`, `spanId`, `correlationId`, `service`, and `environment` for instant cross-correlation.

---

## 🛡️ Resilience & Fault Tolerance

The platform is engineered to prevent cascading failures in distributed environments:

### Circuit Breakers (`opossum` & `ResilientHttpClient`)

- Inter-service HTTP calls (such as Gateway $\to$ Matching Service or Event Service $\to$ User Service) are wrapped in resilient circuit breakers.
- **Fail-Fast Behavior**: If downstream error rate exceeds 50% across 5 consecutive requests, the circuit trips to `OPEN`. Downstream calls immediately fail fast without consuming connection pools or socket threads.
- **Graceful Fallbacks**:
  - When Matching Service trips open, the API Gateway immediately serves a **curated catalog of popular hobbies** (`fallback: true`), preserving user browsing experience without error screens.
  - When User Service trips open during event creation, Event Service responds with a non-blocking `503 Service Unavailable` with explicit retry guidelines.
- **Automatic Cooldown & Recovery**: After a configurable reset timeout (default 10s–30s), the circuit transitions to `HALF_OPEN`, allowing trial probe traffic to verify upstream health before restoring `CLOSED` status.

### Bounded Consumer Retries & Dead-Letter Queues (DLQ)

- RabbitMQ consumers track retry attempts using the `x-retry-count` header.
- Transient errors trigger exponential backoff with jitter up to **3 retry attempts**.
- Poison pill messages that fail 3 times are rejected with `requeue=false` and routed to the Dead Letter Exchange (`hoppy_dlx`) and holding queue (`dead_letter_q`).
- Engineers can inspect poisoned payloads and safely trigger replay using the authenticated `POST /internal/replay-dlq` endpoint.

---

## 📊 Verified Performance Benchmarks

All performance claims in Hoppy are backed by empirical measurement suites located in `docs/benchmarks/`. Unsupported or theoretical guarantees have been deliberately excised:

| Benchmark Test                 | SRS Requirement                                              | Measured Empirical Result                           | Margin vs Target                               | Benchmark Documentation                                                                                       |
| ------------------------------ | ------------------------------------------------------------ | --------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Gateway Read Latency**       | p95 < 150ms under normal load (`NFR-PERF-001`)               | **9.40 ms** (p95)<br>3.25 ms (mean)                 | **93.7% faster** than SLA ceiling              | [gateway-read-p95-profile.md](file:///home/eyu/Hoppy/docs/benchmarks/gateway-read-p95-profile.md)             |
| **Geospatial Query Speed**     | Execution < 250ms on 100,000 events (`NFR-PERF-003`)         | **3.65 ms** (mean)<br>8.74 ms (max)                 | **96.5% faster** than SLA ceiling              | [geospatial-100k-benchmark.md](file:///home/eyu/Hoppy/docs/benchmarks/geospatial-100k-benchmark.md)           |
| **Gateway Cluster Throughput** | $\ge$ 1,500 RPS on 2-node cluster without memory degradation | **1,584.44 RPS** sustained<br>Zero RSS memory leaks | **+5.6% above** required throughput            | [gateway-1500rps-cluster-report.md](file:///home/eyu/Hoppy/docs/benchmarks/gateway-1500rps-cluster-report.md) |
| **Docker Container Sizes**     | Target < 150MB per production image (`HOPPY-30`)             | Audited & documented with explicit justifications   | Documented exceptions for ML & Prisma runtimes | [docker-image-sizes.md](file:///home/eyu/Hoppy/docs/benchmarks/docker-image-sizes.md)                         |

---

## 📚 Architecture Decision Records (ADRs)

Key architectural trade-offs are documented following the Michael Nygard format in `docs/adr/`:

- **[ADR-001: RabbitMQ over Apache Kafka](file:///home/eyu/Hoppy/docs/adr/ADR-001-rabbitmq-over-kafka.md)**: Explains the selection of AMQP topic routing and native dead-lettering over Kafka log partitioning for Hoppy's event topology.
- **[ADR-002: Database-per-Service & Eventual Consistency](file:///home/eyu/Hoppy/docs/adr/ADR-002-database-per-service-eventual-consistency.md)**: Details polyglot storage isolation (PostgreSQL + MongoDB + Redis) and asynchronous rating reconciliation.
- **[ADR-003: Custom Express API Gateway vs. Kong](file:///home/eyu/Hoppy/docs/adr/ADR-003-custom-express-gateway-vs-kong.md)**: Justifies building an Express.js TypeScript gateway for custom middleware and resilient fallbacks paired with NGINX Ingress.
- **[ADR-004: Kubernetes Storage & Secret Management](file:///home/eyu/Hoppy/docs/adr/ADR-004-kubernetes-storage-and-secret-management.md)**: Establishes `ReadWriteOnce` CSI storage classes, StatefulSet volume claim templates, and secret injection protocols.
- **[ADR-005: Application Workloads, Ingress, and Autoscaling](file:///home/eyu/Hoppy/docs/adr/ADR-005-kubernetes-workloads-ingress-and-autoscaling.md)**: Details zero-downtime rolling updates, readiness probe traffic gating, and HPA configurations for Event and User services.
- **[ADR-006: Immutable Releases, Vulnerability Scanning, and Rollback](file:///home/eyu/Hoppy/docs/adr/ADR-006-immutable-releases-vulnerability-scanning-and-rollback.md)**: Documents immutable git commit SHA tagging, Trivy vulnerability gating, and automated canary rollback procedures.

> Complete ADR index and context links: [docs/adr/README.md](file:///home/eyu/Hoppy/docs/adr/README.md).

---

## 🎬 Interactive Demo & Portfolio Walkthrough

Looking to reproduce the platform's core architectural scenarios or prepare for system design technical interviews?

### 1. Interactive 5-Minute Demo Script

We provide an executable demonstration script that validates distributed tracing, circuit breaker tripping/recovery, and Python recommendation caching:

```bash
# Run simulated dry-run (no Docker required)
./scripts/demo-walkthrough.sh --dry-run

# Run against a live local cluster
./scripts/demo-walkthrough.sh --live
```

### 2. Guided Portfolio Materials

- **[5-Minute Technical Demo Guide](file:///home/eyu/Hoppy/docs/portfolio/5-minute-demo.md)**: Minute-by-minute demo walkthrough with curl snippets, Jaeger trace representations, and system design interview talking points.
- **[Engineering Blog Deep-Dive](file:///home/eyu/Hoppy/docs/portfolio/engineering-blog-walkthrough.md)**: Full-length publication-ready engineering article detailing the challenges, architectural solutions, and trade-offs made while building Hoppy.

---

## 💻 Modern Web Client (Phase 6)

The Hoppy frontend is an enterprise-grade, high-contrast discovery application connecting directly to the API Gateway:

- **Stack**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, and shadcn/ui.
- **Design Language**: Monochromatic black-and-white base (`#09090b` / `#ffffff`), razor-sharp 1px neutral borders, solid emerald green primary accents (`#16a34a` / `#22c55e`), and **strictly zero CSS gradients**.
- **Interactive Geospatial Discovery**: Dual-pane MapLibre GL vector map with localized event radius filtering and optimistic RSVP state management.
- **Personalized Recommendations**: Dynamic "For You" carousel powered by the Python Matching Service TF-IDF cosine similarity engine.

> Detailed engineering specifications, design tokens, and phased execution roadmap: [docs/phases/phase-6-frontend-application.md](file:///home/eyu/Hoppy/docs/phases/phase-6-frontend-application.md).

---

## 🔒 Security & Release Governance

- **Non-Root Execution (`NFR-SEC-003`)**: All containers execute as unprivileged users (`USER hoppy` / `USER appuser`, UID:GID 1001:1001).
- **Automated Container Scanning**: Every PR and image build is scanned with Aqua Security **Trivy** (`vuln` scanner). Deployments fail on any fixable `CRITICAL` vulnerability.
- **Immutable Releases**: Images are published to GitHub Container Registry (`ghcr.io/eyualpha/hoppy-*`) tagged with immutable commit SHAs. Mutable `latest` tags are prohibited in production deployments.
- **Credential Hygiene**: Real credentials, API keys, and database passwords are never committed to version control; production secrets are injected dynamically via Kubernetes Secrets.

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
