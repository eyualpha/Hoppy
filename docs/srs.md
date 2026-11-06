# Software Requirements Specification (SRS)
## Project Name: Hoppy — Event & Hobby Discovery Platform
**Document Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** October 28, 2026  
**Standard:** Compliant with IEEE 830 / ISO/IEC/IEEE 29148  

---

## Table of Contents
1. [Introduction](#1-introduction)
   - 1.1 [Purpose](#11-purpose)
   - 1.2 [Document Conventions](#12-document-conventions)
   - 1.3 [Intended Audience](#13-intended-audience)
   - 1.4 [Product Scope](#14-product-scope)
   - 1.5 [References](#15-references)
2. [Overall Description](#2-overall-description)
   - 2.1 [Product Perspective](#21-product-perspective)
   - 2.2 [System Architecture Diagram](#22-system-architecture-diagram)
   - 2.3 [User Classes and Personas](#23-user-classes-and-personas)
   - 2.4 [Operating Environment](#24-operating-environment)
   - 2.5 [Design and Implementation Constraints](#25-design-and-implementation-constraints)
   - 2.6 [Assumptions and Dependencies](#26-assumptions-and-dependencies)
3. [External Interface Requirements](#3-external-interface-requirements)
   - 3.1 [API Gateway Interface](#31-api-gateway-interface)
   - 3.2 [Software & Database Interfaces](#32-software--database-interfaces)
   - 3.3 [Communications Interfaces](#33-communications-interfaces)
4. [System Features & Functional Requirements](#4-system-features--functional-requirements)
   - 4.1 [API Gateway & Edge Security](#41-api-gateway--edge-security)
   - 4.2 [User & Identity Management Service](#42-user--identity-management-service)
   - 4.3 [Hobby & Category Catalog Service](#43-hobby--category-catalog-service)
   - 4.4 [Event Scheduling & RSVP Service](#44-event-scheduling--rsvp-service)
   - 4.5 [Matching & Recommendation Engine Service](#45-matching--recommendation-engine-service)
   - 4.6 [Notification & Messaging Service](#46-notification--messaging-service)
   - 4.7 [Review & Rating Aggregation Service](#47-review--rating-aggregation-service)
5. [Non-Functional Requirements (NFRs)](#5-non-functional-requirements-nfrs)
   - 5.1 [Performance Requirements](#51-performance-requirements)
   - 5.2 [Reliability & Fault Tolerance](#52-reliability--fault-tolerance)
   - 5.3 [Security Requirements](#53-security-requirements)
   - 5.4 [Observability & Telemetry](#54-observability--telemetry)
   - 5.5 [Maintainability & Extensibility](#55-maintainability--extensibility)
6. [Data Requirements & Schema Dictionary](#6-data-requirements--schema-dictionary)
   - 6.1 [Relational Schemas (PostgreSQL)](#61-relational-schemas-postgresql)
   - 6.2 [Document Schemas (MongoDB)](#62-document-schemas-mongodb)
   - 6.3 [Cache & Transient Structures (Redis)](#63-cache--transient-structures-redis)
   - 6.4 [Domain Event Contract Dictionary](#64-domain-event-contract-dictionary)
7. [Appendix & Traceability Matrix](#7-appendix--traceability-matrix)

---

## 1. Introduction

### 1.1 Purpose
This document constitutes the formal Software Requirements Specification (SRS) for **Hoppy**, an event-driven, microservices-based Event & Hobby Discovery Platform. This specification defines both the functional and non-functional requirements, architectural contracts, external interfaces, and domain models necessary for the implementation, verification, and deployment of the Hoppy backend platform.

### 1.2 Document Conventions
This specification adheres to the following conventions:
- **Requirement IDs**: Formatted as `[REQ-SERVICE-NUM]` (e.g., `REQ-GATEWAY-001`, `REQ-EVENT-004`).
- **RFC 2119 Keywords**: 
  - **SHALL / MUST**: Absolute requirement.
  - **SHOULD**: Highly recommended practice.
  - **MAY**: Optional feature.

### 1.3 Intended Audience
- **Backend Engineers**: For implementation, API contract adherence, and microservice boundary containment.
- **DevOps / SRE Engineers**: For provisioning container orchestration (Kubernetes), CI/CD pipelines, and observability stacks.
- **QA / Test Automation Engineers**: For formulating integration, contract, and stress test suites.
- **Technical Reviewers & Interviewers**: To evaluate system design maturity, architectural trade-offs, and enterprise engineering practices.

### 1.4 Product Scope
Hoppy is a distributed backend platform designed to address social fragmentation by connecting users through shared hobbies, localized events, and AI-driven affinity recommendations. The platform is architected as an autonomous suite of polyglot microservices, featuring polyglot persistence, asynchronous message queuing, circuit-breaker fault tolerance, and comprehensive observability.

### 1.5 References
- IEEE Std 830-1998: Recommended Practice for Software Requirements Specifications
- ISO/IEC/IEEE 29148: Systems and software engineering — Life cycle processes — Requirements engineering
- RFC 7519: JSON Web Token (JWT)
- RFC 6749: The OAuth 2.0 Authorization Framework
- OpenTelemetry Specification v1.30+
- The Reactive Manifesto (v2.0)

---

## 2. Overall Description

### 2.1 Product Perspective
Hoppy operates as a modern cloud-native, service-oriented backend. It replaces monolithic bottlenecks by distributing responsibilities across 7 self-contained components:
1. **API Gateway**: Single ingress point handling reverse proxying, rate limiting, and edge auth validation.
2. **User Service**: Identity management, credential hashing, and user interest profiles.
3. **Hobby Service**: Document catalog managing polymorphic hobbies, taxonomies, and difficulty tiers.
4. **Event Service**: Relational transactional core managing localized events, RSVPs, and capacity controls.
5. **Matching Service**: Python-powered ML engine calculating TF-IDF vector similarity over user affinities.
6. **Notification Service**: Asynchronous consumer dispatching transactional emails and managing in-app notifications.
7. **Review Service**: Community feedback collector operating on eventual consistency to aggregate ratings.

### 2.2 System Architecture Diagram

```mermaid
flowchart TD
    Client["Client Applications (Web / Mobile / CLI)"]
    
    subgraph Edge Layer
        GW["API Gateway (Express / Port 3000)\n• JWT Verification\n• Rate Limiting\n• Correlation ID"]
    end
    Client -->|HTTPS / REST| GW

    subgraph Core Microservices
        US["User Service (:4001)\n• TypeScript / Prisma\n• PostgreSQL"]
        HS["Hobby Service (:4002)\n• TypeScript / Mongoose\n• MongoDB"]
        ES["Event Service (:4003)\n• TypeScript / Prisma\n• PostgreSQL"]
        MS["Matching Service (:4005)\n• Python / FastAPI\n• Redis Cache"]
        NS["Notification Service (:4004)\n• TypeScript / Nodemailer\n• MongoDB"]
        RS["Review Service (:4006)\n• TypeScript / Mongoose\n• MongoDB"]
    end

    GW -->|/api/users| US
    GW -->|/api/hobbies| HS
    GW -->|/api/events| ES
    GW -->|/api/recommendations| MS
    GW -->|/api/notifications| NS
    GW -->|/api/reviews| RS

    subgraph Asynchronous Backbone
        MQ["RabbitMQ Message Broker (:5672)\nExchange: hoppy_topic_exchange\nDLX: hoppy_dlx"]
    end

    US -.->|user.registered| MQ
    ES -.->|event.created\nevent.cancelled| MQ
    RS -.->|review.created| MQ

    MQ -.->|event.*| NS
    MQ -.->|user.registered| MS
    MQ -.->|review.created| ES
    MQ -.->|review.created| HS

    subgraph Observability Mesh
        Prom["Prometheus (:9090)"]
        Graf["Grafana (:3001)"]
        Jaeg["Jaeger Tracing (:16686)"]
    end

    GW & US & HS & ES & MS & NS & RS -->|OTel Traces| Jaeg
    Prom -->|Scrape /metrics| GW & US & HS & ES & MS & NS & RS
    Graf -->|Query| Prom
```

### 2.3 User Classes and Personas
- **Guest / Unauthenticated User**: May browse public categories, search hobbies, and explore upcoming events.
- **Registered Explorer**: Authenticated user capable of managing profile interests, RSVPing to events, posting reviews, and receiving recommendations.
- **Event Organizer**: Authenticated user with privileges to create, edit, reschedule, or cancel local events.
- **System Administrator**: Privileged actor capable of soft-deleting malicious content and reviewing Dead Letter Queues (DLQ).

### 2.4 Operating Environment
- **Container Engine**: Docker Engine 24.0+ and Docker Compose v2.20+.
- **Orchestration**: Kubernetes cluster v1.28+ (GKE, EKS, or Minikube for local dev).
- **Node.js Environment**: Node.js v20.x LTS with TypeScript 5.x.
- **Python Environment**: Python 3.12-slim.
- **Databases**: PostgreSQL 16.x, MongoDB 7.x, Redis 7.x.
- **Message Broker**: RabbitMQ 3.13-management.

### 2.5 Design and Implementation Constraints
- **Database-per-Service Principle**: No service SHALL directly connect to or query a database owned by another microservice. All data interchange MUST occur via REST endpoints or RabbitMQ events.
- **Synchronous Isolation**: Synchronous inter-service HTTP calls SHALL be wrapped in Circuit Breakers to prevent cascading failure.
- **Stateless Services**: All microservice containers MUST remain completely stateless to support horizontal autoscaling via Kubernetes HPA.

### 2.6 Assumptions and Dependencies
- Network connectivity between containers is guaranteed via internal Docker/Kubernetes DNS resolution.
- External SMTP relays (e.g., SendGrid, Ethereal) maintain an operational SLA of at least 99.9%.

---

## 3. External Interface Requirements

### 3.1 API Gateway Interface
- **Base Ingress URL**: `http://localhost:3000` (Dev) / `https://api.hoppy.dev` (Prod).
- **Format**: All payloads MUST conform to `application/json` encoded in UTF-8.
- **Standard Header Injection**: The gateway SHALL inject the following headers on proxied requests:
  - `x-request-id`: UUIDv4 tracking incoming requests across all downstream logs.
  - `x-user-id`: Decoded JWT subject ID (if authenticated).
  - `traceparent`: W3C distributed tracing context.

### 3.2 Software & Database Interfaces
- **PostgreSQL**: Accessed via Prisma ORM using standard connection pooling (min 5, max 20 connections per service).
- **MongoDB**: Accessed via Mongoose ODM over replica-set capable connection strings.
- **Redis**: Accessed via `ioredis` (Node.js) and `redis-py` (Python) with a connection timeout of 1500ms.
- **RabbitMQ**: AMQP 0-9-1 protocol via `amqplib` (Node.js) and `pika` (Python).

### 3.3 Communications Interfaces
- **Synchronous**: RESTful HTTP/1.1 and HTTP/2 over TLS 1.3.
- **Asynchronous**: AMQP message passing over Topic and Fanout Exchanges.

---

## 4. System Features & Functional Requirements

### 4.1 API Gateway & Edge Security
- **[REQ-GW-001] Routing**: The Gateway SHALL route client requests to the corresponding microservice based on URL path prefixes:
  - `/api/users/*` $\rightarrow$ User Service
  - `/api/hobbies/*` $\rightarrow$ Hobby Service
  - `/api/events/*` $\rightarrow$ Event Service
  - `/api/recommendations/*` $\rightarrow$ Matching Service
  - `/api/notifications/*` $\rightarrow$ Notification Service
  - `/api/reviews/*` $\rightarrow$ Review Service
- **[REQ-GW-002] Rate Limiting**: The Gateway SHALL limit incoming requests to a maximum of 100 requests per minute per IP address. Exceeding limits SHALL trigger HTTP 429 Too Many Requests.
- **[REQ-GW-003] Correlation Injection**: The Gateway SHALL check for an existing `x-correlation-id` header; if missing, it MUST generate a new UUIDv4 and propagate it to downstream services.
- **[REQ-GW-004] CORS Configuration**: The Gateway SHALL support configurable Cross-Origin Resource Sharing (CORS) whitelists.

### 4.2 User & Identity Management Service
- **[REQ-USER-001] Registration**: The system SHALL allow new users to register with an email, password, username, and initial array of interest tags.
- **[REQ-USER-002] Password Security**: Passwords MUST be hashed using `bcrypt` with a work factor (salt rounds) of no less than 10.
- **[REQ-USER-003] Authentication Tokens**: Upon successful login, the system SHALL issue an Access Token (15-minute validity) and a Refresh Token (7-day validity).
- **[REQ-USER-004] User Profile Management**: Authenticated users SHALL be able to retrieve and update their profile bio, avatar URL, and interest preferences.
- **[REQ-USER-005] Internal User Validation**: The service SHALL expose an internal endpoint (`GET /internal/users/:id/validate`) protected by a pre-shared service key to allow peer services to verify user existence.
- **[REQ-USER-006] Event Emission**: Upon successful user registration, the service MUST emit a `user.registered` event to the message broker.

### 4.3 Hobby & Category Catalog Service
- **[REQ-HOBBY-001] Hierarchical Taxonomy**: The system SHALL support categories with optional parent categories to represent hierarchical trees (e.g., Sports $\rightarrow$ Climbing).
- **[REQ-HOBBY-002] Catalog Search**: The system SHALL support full-text searching over hobby names, descriptions, and tag arrays.
- **[REQ-HOBBY-003] Filtering**: Hobbies SHALL be filterable by category, difficulty (`beginner`, `intermediate`, `advanced`), and tags.
- **[REQ-HOBBY-004] Soft Deletion**: Deleted hobbies SHALL have an `isDeleted` flag set to `true` rather than physical removal to preserve historical references.
- **[REQ-HOBBY-005] Eventual Popularity Sync**: The service SHALL consume `review.created` events to dynamically adjust a hobby's popularity score.

### 4.4 Event Scheduling & RSVP Service
- **[REQ-EVENT-001] Event Creation**: Authenticated users SHALL be allowed to create events specifying title, description, hobbyId, location (city, street, latitude, longitude), date/time, and maximum attendee capacity.
- **[REQ-EVENT-002] Organizer Verification**: Before creating an event, the Event Service SHALL verify with User Service that the `organizerId` exists using a circuit-breaker-protected internal HTTP call.
- **[REQ-EVENT-003] Geospatial Discovery**: The system SHALL allow users to query events within a specified radius (in kilometers) from given latitude and longitude coordinates using Haversine formula calculation.
- **[REQ-EVENT-004] Atomicity of RSVP**: The system SHALL guarantee atomic RSVP operations. When `currentAttendees` reaches `maxAttendees`, further `GOING` RSVPs MUST be rejected with HTTP 409 Conflict.
- **[REQ-EVENT-005] Event Cancellation**: The event organizer SHALL have the right to cancel an event. Cancelling an event MUST update status to `CANCELLED` and publish an `event.cancelled` event.

### 4.5 Matching & Recommendation Engine Service
- **[REQ-MATCH-001] Vector Computation**: The Python service SHALL compute TF-IDF feature matrices combining user interest tags with hobby catalog descriptions.
- **[REQ-MATCH-002] Similarity Ranking**: Recommendations SHALL be ranked based on cosine similarity scores ranging from 0.0 to 1.0.
- **[REQ-MATCH-003] Score Caching**: Computed recommendations for a given user SHALL be cached in Redis with a Time-To-Live (TTL) of 3600 seconds (1 hour).
- **[REQ-MATCH-004] Async Cache Invalidation**: The service SHALL listen for `user.registered` and `user.updated` events to evict stale recommendation caches.

### 4.6 Notification & Messaging Service
- **[REQ-NOTIF-001] Event Notification**: Upon receiving an `event.cancelled` message, the service SHALL create an in-app notification for all users who held an active RSVP.
- **[REQ-NOTIF-002] Welcome Email Dispatch**: Upon consuming `user.registered`, the service SHALL render an HTML welcome email and queue it for SMTP delivery.
- **[REQ-NOTIF-003] In-App Inbox**: The service SHALL allow users to retrieve their paginated notifications, mark individual notifications as read, and batch mark all as read.
- **[REQ-NOTIF-004] Dead Letter Queueing**: If a notification handler throws an uncaught error, the message SHALL be retried up to 3 times before being rejected to `hoppy_dlx`.

### 4.7 Review & Rating Aggregation Service
- **[REQ-REV-001] Review Submission**: Authenticated users SHALL be permitted to submit a 1-to-5 star rating and comment for an event or hobby.
- **[REQ-REV-002] Uniqueness**: A user SHALL NOT submit more than one review for the same target entity.
- **[REQ-REV-003] Statistical Aggregation**: The service SHALL calculate and return statistical metrics (mean rating, total count, rating distribution) for any target entity.
- **[REQ-REV-004] Eventual Consistency Broadcast**: Upon persisting a review, the service MUST emit a `review.created` event containing the target entity ID, new rating, and updated running mean.

---

## 5. Non-Functional Requirements (NFRs)

### 5.1 Performance Requirements
- **[NFR-PERF-001] Response Time**: 95% of read requests (p95) served through the API Gateway SHALL respond in under 150ms under normal load.
- **[NFR-PERF-002] Geospatial Query Latency**: Geospatial queries over a dataset of 100,000 events SHALL return in under 250ms.
- **[NFR-PERF-003] Throughput**: The API Gateway SHALL sustain at least 1,500 requests per second (RPS) on a standard 2-node cluster without memory degradation.

### 5.2 Reliability & Fault Tolerance
- **[NFR-REL-001] Circuit Breakers**: All synchronous inter-service calls MUST trip OPEN when error rates exceed 50% over a 10-second rolling window, entering a HALF-OPEN probe state after 10 seconds.
- **[NFR-REL-002] Availability**: The core read APIs SHALL maintain an availability SLA of 99.9% uptime excluding scheduled maintenance windows.
- **[NFR-REL-003] Graceful Degradation**: If the Matching Service is unreachable, the API Gateway SHALL return a curated default list of popular hobbies rather than failing with an error.

### 5.3 Security Requirements
- **[NFR-SEC-001] Token Cryptography**: Access tokens MUST be digitally signed using HMAC-SHA256 (HS256) or RSA-SHA256 (RS256).
- **[NFR-SEC-002] Secret Management**: Database credentials, private keys, and API tokens SHALL NOT be stored in source code; they MUST be injected via Kubernetes Secrets or Docker environment files.
- **[NFR-SEC-003] Non-Root Containers**: All production Docker images MUST execute under a dedicated non-root user (e.g., `USER node` or `USER appuser`).

### 5.4 Observability & Telemetry
- **[NFR-OBS-001] Metrics Exposure**: Every service MUST expose a Prometheus-formatted `/metrics` endpoint on its assigned internal port.
- **[NFR-OBS-002] Standard Probes**: Every service MUST implement `/health` (liveness) and `/health/ready` (readiness) probes responding within 200ms.
- **[NFR-OBS-003] Distributed Tracing**: Every service MUST propagate the W3C `traceparent` context and forward span telemetry to the Jaeger collector.

### 5.5 Maintainability & Extensibility
- **[NFR-MAINT-001] Test Coverage**: Automated unit and integration test suites MUST achieve a minimum of 75% statement coverage across all core services.
- **[NFR-MAINT-002] Open Semantic Versioning**: All internal service APIs and shared event contracts MUST follow Semantic Versioning (SemVer 2.0.0).

---

## 6. Data Requirements & Schema Dictionary

### 6.1 Relational Schemas (PostgreSQL)

#### User Service (`hoppy_users`)
```sql
CREATE TABLE "User" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "email" VARCHAR(255) UNIQUE NOT NULL,
    "username" VARCHAR(50) UNIQUE NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "firstName" VARCHAR(100),
    "lastName" VARCHAR(100),
    "bio" TEXT,
    "avatarUrl" VARCHAR(500),
    "interests" TEXT[] DEFAULT '{}',
    "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "idx_user_email" ON "User"("email");
```

#### Event Service (`hoppy_events`)
```sql
CREATE TYPE "EventStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CANCELLED', 'COMPLETED');
CREATE TYPE "RsvpStatus" AS ENUM ('GOING', 'MAYBE', 'NOT_GOING');

CREATE TABLE "Event" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "hobbyId" VARCHAR(64) NOT NULL,
    "organizerId" UUID NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "address" VARCHAR(255) NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "startDate" TIMESTAMP WITH TIME ZONE NOT NULL,
    "endDate" TIMESTAMP WITH TIME ZONE,
    "maxAttendees" INT NOT NULL DEFAULT 20,
    "currentAttendees" INT NOT NULL DEFAULT 0,
    "status" "EventStatus" DEFAULT 'PUBLISHED',
    "averageRating" FLOAT DEFAULT 0.0,
    "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Rsvp" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "eventId" UUID NOT NULL REFERENCES "Event"("id") ON DELETE CASCADE,
    "userId" UUID NOT NULL,
    "status" "RsvpStatus" DEFAULT 'GOING',
    "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "uq_event_user" UNIQUE ("eventId", "userId")
);
CREATE INDEX "idx_event_geo" ON "Event"("latitude", "longitude");
```

### 6.2 Document Schemas (MongoDB)

#### Hobby Service (`hoppy_hobbies`)
```javascript
// Hobbies Collection
{
  "_id": ObjectId("..."),
  "name": "Bouldering",
  "slug": "bouldering",
  "description": "Indoor and outdoor climbing on low rock formations.",
  "category": ObjectId("..."), // Ref to categories
  "tags": ["climbing", "fitness", "grip"],
  "difficulty": "intermediate", // Enum: beginner, intermediate, advanced
  "popularity": 78,
  "isDeleted": false,
  "createdAt": ISODate("..."),
  "updatedAt": ISODate("...")
}
```

#### Review Service (`hoppy_reviews`)
```javascript
// Reviews Collection
{
  "_id": ObjectId("..."),
  "userId": "d290f1ee-6c54-4b01-90e6-d701748f0851",
  "targetId": "c390f2ee-1a54-4c02-80e6-d701748f0899",
  "targetType": "EVENT", // Enum: EVENT, HOBBY
  "rating": 5, // Range: 1 to 5
  "title": "Incredible energy and community!",
  "comment": "Had a fantastic time climbing with everyone.",
  "createdAt": ISODate("..."),
  "updatedAt": ISODate("...")
}
```

### 6.3 Cache & Transient Structures (Redis)
- `rec:hobbies:{userId}` $\rightarrow$ JSON array of top-10 recommended hobbies (TTL: 3600s).
- `user:interests:{userId}` $\rightarrow$ Redis Set storing string interest tags for rapid vectorization.
- `rl:ip:{ipAddress}` $\rightarrow$ Rate limiter sliding window counter (TTL: 60s).

### 6.4 Domain Event Contract Dictionary

| Event Name | Routing Key | Source Service | Consumer Services | Payload Summary |
|---|---|---|---|---|
| `user.registered` | `user.registered` | User Service | Notification, Matching | `{ userId, email, username, interests }` |
| `user.updated` | `user.updated` | User Service | Matching | `{ userId, email, username, interests }` |
| `event.created` | `event.created` | Event Service | Notification, Matching | `{ id, title, hobbyId, location, startDate }` |
| `event.cancelled`| `event.cancelled` | Event Service | Notification | `{ eventId, organizerId, reason }` |
| `review.created` | `review.created` | Review Service | Event, Hobby | `{ targetId, targetType, rating, aggregateAvg }` |

All messages use the shared versioned JSON envelope (`eventId`, `timestamp`, `version`,
and typed `data`) and the durable `hoppy_topic_exchange` topic exchange. User Service
registration/profile persistence uses a transactional outbox with at-least-once
delivery; consumers deduplicate using `eventId`.

---

## 7. Appendix & Traceability Matrix

| Requirement ID | Microservice Owner | Primary Technology | NFR Verification Method |
|---|---|---|---|
| `REQ-GW-001` | API Gateway | Node.js / Express | Integration Test / Reverse Proxy Probe |
| `REQ-USER-002` | User Service | bcrypt / TypeScript | Unit Test / Salt Work Factor Verification |
| `REQ-HOBBY-002` | Hobby Service | MongoDB Text Index | Query Plan & Full-Text Search Benchmark |
| `REQ-EVENT-003` | Event Service | PostgreSQL Haversine | Geospatial Precision & Latency Benchmark |
| `REQ-MATCH-002` | Matching Service | Python / scikit-learn | Accuracy Test / Cosine Ranking Assertions |
| `REQ-NOTIF-004` | Notification Service | RabbitMQ DLX | Chaos Test / Uncaught Exception Poison Injection |
| `REQ-REV-004` | Review Service | RabbitMQ / Mongoose | End-to-End Eventual Consistency Test |

---

**End of Specification.**  
*Hoppy Platform Engineering Team — 2026*
