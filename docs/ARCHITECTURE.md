# 🏛️ Hoppy Platform — Authoritative Architecture & Component Inventory

**Document Reference**: SRS §2.1, §2.2, §2.5, §3.1–3.3, §4.1–4.7, §5.1–5.4, §6.1–6.4  
**Status**: Authoritative Engineering Baseline  
**Revision**: Phase 5 Final  

---

## 1. Authoritative Seven-Component Service Inventory

The Hoppy platform is composed of seven decoupled, polyglot microservices. Each service maintains strict boundary isolation, domain autonomy, dedicated persistent storage, and independent lifecycle management:

| # | Service Name | Runtime & Framework | Persistence Engine | Primary Responsibilities | Health / Metrics Probes | Port (Host / K8s) |
|---|---|---|---|---|---|---|
| **1** | **API Gateway** | Node.js 20+ / Express 4 / TypeScript | Redis (Cache & Rate Limiting) | Edge reverse proxy, JWT verification, rate limiting, correlation ID injection, circuit breaking, curated fallback catalog | `/health`, `/health/ready`, `/metrics` | `3000` / `3000` |
| **2** | **User Service** | Node.js 20+ / Express 4 / Prisma ORM | PostgreSQL (`hoppy_users`) | Identity management, credential hashing (bcrypt), user profile management, user interest affinity vectors, transactional outbox | `/health`, `/health/ready`, `/metrics` | `4001` / `4001` |
| **3** | **Hobby Service** | Node.js 20+ / Express 4 / Mongoose ODM | MongoDB (`hoppy_hobbies`) | Hierarchical hobby catalog, category taxonomies, tag indexing, dynamic attributes, popularity score caching | `/health`, `/health/ready`, `/metrics` | `4002` / `4002` |
| **4** | **Event Service** | Node.js 20+ / Express 4 / Prisma ORM | PostgreSQL (`hoppy_events`) | Event lifecycle management, ACID concurrency for RSVPs (`maxAttendees` ceiling), composite B-tree geospatial queries, Haversine filtering | `/health`, `/health/ready`, `/metrics` | `4003` / `4003` |
| **5** | **Notification Service** | Node.js 20+ / Express 4 / Mongoose ODM | MongoDB (`hoppy_notifications`) | Asynchronous domain event consumers, transactional welcome/cancellation emails, in-app notification audit logs, bounded consumer retries | `/health`, `/health/ready`, `/metrics` | `4004` / `4004` |
| **6** | **Matching Service** | Python 3.12+ / FastAPI / scikit-learn | Redis (Vector Caching & Scores) | Vector-based TF-IDF cosine similarity recommendations, affinity calculation, async profile synchronization, cache eviction on profile updates | `/health`, `/health/ready`, `/metrics` | `4005` / `4005` |
| **7** | **Review Service** | Node.js 20+ / Express 4 / Mongoose ODM | MongoDB (`hoppy_reviews`) | User reviews and ratings, statistical aggregation (Bayesian / running mean), transactional outbox publisher for eventual consistency | `/health`, `/health/ready`, `/metrics` | `4006` / `4006` |

---

## 2. Complete Collision-Free Port & Network Allocation

All host, container, and Kubernetes Service ports are allocated according to a strict collision-free schema:
- **Port `3000`**: Sole public edge entry point reserved for the **API Gateway**.
- **Port `3001`**: Reserved for the **Grafana** observability dashboard.
- **Ports `4001`–`4006`**: Reserved for domain microservices.
- **Standard Backing Service Ports**: PostgreSQL (`5432`), MongoDB (`27017`), Redis (`6379`), RabbitMQ AMQP (`5672`), RabbitMQ Admin UI (`15672`).
- **Observability Ports**: Prometheus (`9090`), Jaeger UI (`16686`), Jaeger OTLP gRPC (`4317`), Jaeger OTLP HTTP (`4318`).

```
                ┌────────────────────────────────────────┐
                │        Client Requests (REST)          │
                └───────────────────┬────────────────────┘
                                    │ :3000
                        ┌───────────▼───────────┐
                        │      API Gateway      │
                        └───┬───┬───┬───┬───┬───┘
          :4001 ┌───────────┘   │   │   │   │   └───────────┐ :4006
                │         :4002 │   │   │   │ :4005         │
        ┌───────▼──────┐ ┌──────▼─┐ │ ┌─▼───▼──┐ ┌──────────▼──────┐
        │ User Service │ │ Hobby  │ │ │Matching│ │ Review Service  │
        └───────┬──────┘ └──────┬─┘ │ └─┬──────┘ └──────────┬──────┘
                │               │   │   │                   │
                │         :4003 │   │   │                   │
                │        ┌──────▼───┴─┐ │                   │
                │        │EventService│ │                   │
                │        └──────┬─────┘ │                   │
                │               │       │ :4004             │
                │               │     ┌─▼──────────────────┐│
                │               │     │Notification Service││
                │               │     └─┬──────────────────┘│
                │               │       │                   │
        ════════╪═══════════════╪═══════╪═══════════════════╪════════
                │               │       │                   │
                ▼               ▼       ▼                   ▼
           [RabbitMQ Topic Exchange: hoppy_topic_exchange / DLX: hoppy_dlx]
```

---

## 3. RabbitMQ Exchange, Queue, and Routing Architecture

Asynchronous message choreography operates through RabbitMQ (AMQP 0-9-1) using structured topic exchanges and dedicated dead-letter mechanisms:

### Exchanges
1. **`hoppy_topic_exchange`** (Topic Exchange, Durable):
   Primary application event bus for domain events published by User, Event, and Review services.
2. **`hoppy_dlx`** (Fanout / Direct Exchange, Durable):
   Dead-letter exchange receiving messages rejected after consuming all configured retry attempts.

### Queue & Binding Matrix

| Queue Name | Bound Exchange | Routing Key Pattern | Consumer Service | Purpose |
|---|---|---|---|---|
| `notification_events_q` | `hoppy_topic_exchange` | `event.*`, `user.registered` | Notification Service | Dispatches welcome emails, attendee cancellation notices, and in-app alerts |
| `matching_events_q` | `hoppy_topic_exchange` | `user.registered`, `user.updated`, `hobby.*` | Matching Service | Projects interest affinities, invalidates cached recommendation vectors |
| `event_review_events_q` | `hoppy_topic_exchange` | `review.created` | Event Service | Aggregates event ratings (`averageRating`, `reviewCount`) |
| `hobby_review_events_q` | `hoppy_topic_exchange` | `review.created` | Hobby Service | Aggregates hobby ratings (`averageRating`, `reviewCount`) |
| `notification_events_retry` | *(Direct)* | `notification_events_retry` | Notification Service | Dead-letter retry delay queue with TTL and dead-letter back to primary queue |
| `matching_events_retry` | *(Direct)* | `matching_events_retry` | Matching Service | Python consumer retry queue with message TTL |
| `dead_letter_q` | `hoppy_dlx` | `#` | Shared / Admin | Primary dead-letter holding queue for poisoned or exhausted messages |
| `notification_dlq` | `hoppy_dlx` | `#` | Notification Service | Secondary service-specific DLQ for audit and manual replay |

---

## 4. Bounded Consumer Retry & Dead-Letter Queue (DLQ) Protocol

To guarantee that temporary network blips or downstream database slowdowns do not drop events—while preventing **poison pills** from infinitely blocking consumer queues—all microservice consumers implement the standardized Hoppy Bounded Retry Protocol:

```
[Incoming AMQP Message]
         │
         ▼
 ┌───────────────┐
 │ Process Event │
 └───────┬───────┘
         │
    ┌────┴────┐
 Success?  Failure
    │         │
    ▼         ▼
  [ACK]   Retry Count < 3?
              │
          ┌───┴───┐
        YES       NO
          │        │
          ▼        ▼
    Increment    [NACK (requeue=false)]
  x-retry-count    │
    and Delay      ▼
     to Retry   Routed to hoppy_dlx
      Queue        │
          │        ▼
          │   [dead_letter_q]
          └──────►(Audit & Replay Tooling)
```

### Standardized Headers & Tracking
Every retried message tracks lifecycle state in AMQP message headers:
- `x-retry-count`: Integer counter incremented on each retry (0 $\to$ 1 $\to$ 2 $\to$ 3).
- `x-original-exchange`: The exchange where the message was initially published (`hoppy_topic_exchange`).
- `x-original-routing-key`: The original topic routing key (e.g., `event.cancelled`).
- `x-death-reason`: Human-readable error message and stack trace from the failure.

### Retry & DLQ Lifecycle Rules
1. **Max Retries**: Exactly **3 attempts**.
2. **Exponential Backoff with Jitter**:
   $$\text{Delay}(n) = \min(\text{retryDelayMs} \times (\text{backoffMultiplier})^n + \text{jitter}, \text{maxRetryDelayMs})$$
   Default base delay: $1,000\text{ms}$, multiplier: $2$, cap: $30,000\text{ms}$.
3. **Dead-Letter Routing**: On the 4th failure, the consumer issues `nack(message, false, false)` (`requeue=false`). RabbitMQ routes the message directly into `hoppy_dlx` $\to$ `dead_letter_q`.
4. **Administrative Replay API**:
   Notification Service exposes an authenticated endpoint `POST /api/notifications/dlq/replay` allowing operational engineers to safely re-inject resolved DLQ messages back into the primary processing queue.

---

## 5. API & Event Schema Versioning Specifications

### 5.1 HTTP REST API Versioning
All public HTTP APIs exposed through the Gateway or internally between services adhere to semantic URI path prefixing:
- **Public Routes**: `/api/{domain}` (e.g., `/api/events`, `/api/users`, `/api/recommendations`).
- **Internal Microservice Routes**: `http://{service-name}:{port}/api/{domain}`.
- **Health & Probes**: Standardized across all 7 services at root:
  - `GET /health`: Liveness probe (checks process responsiveness).
  - `GET /health/ready`: Readiness probe (verifies database/Redis/RabbitMQ connectivity).
  - `GET /metrics`: Prometheus metrics scrape target.

### 5.2 Domain Event Envelope Contract (`version: 1`)
All asynchronous domain events share a strict TypeScript/JSON envelope contract defined in `@hoppy/shared`:

```typescript
export interface BaseEvent<T> {
  eventId: string;          // UUID v4
  eventType: DomainEvents;  // e.g. 'event.cancelled', 'user.registered'
  timestamp: string;        // ISO-8601 UTC
  version: 1;               // Integer contract version
  data: T;                  // Typed payload body
  traceparent?: string;     // W3C distributed trace context
  correlationId?: string;   // End-to-end request/correlation identifier
}
```

---

## 6. Notification Recipient Discovery Rules

The Notification Service strictly adheres to business rules for recipient resolution, preventing unauthorized notifications and cross-database boundary violations:

### Rule 1: User Registration (`user.registered`)
- **Recipient**: The newly registered user (`data.email`).
- **Actions**:
  1. Creates an in-app notification in MongoDB (`type: 'WELCOME'`).
  2. Dispatches a transactional welcome email via Nodemailer SMTP with customized interest highlights.

### Rule 2: Event Cancellation (`event.cancelled`)
When an organizer cancels an event, notifications must reach all active participants without violating database ownership boundaries:
1. **Attendee Discovery**:
   - *Primary (Enriched Event Contract)*: If the event payload includes `data.attendees`, the consumer filters for active participants (`status === 'GOING' || status === 'MAYBE'`).
   - *Fallback (Internal REST Query)*: If attendees are not embedded, Notification Service executes a synchronous HTTP request to Event Service (`GET /api/events/:id/rsvps`) wrapped in an `opossum` circuit breaker. **Notification Service never connects directly to Event Service's PostgreSQL database.**
2. **Attendee Notification**:
   - Persists an in-app notification for each active attendee with `type: 'EVENT_CANCELLED'`, `reason`, and `metadata.eventId`.
3. **Organizer Confirmation**:
   - Persists a confirmation notification to the event organizer (`userId: data.organizerId`) confirming that the event cancellation has been processed and participants alerted.

### Rule 3: Review Created (`review.created`)
- Emitted when a user submits a rating for an event or a hobby.
- Notifies the event organizer or hobby community maintainers of new community feedback while triggering eventual consistency rating recalculations in Event and Hobby services.
