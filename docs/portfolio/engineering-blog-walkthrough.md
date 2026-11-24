# 🚀 Architecting Hoppy: Building a Resilient, Polyglot Microservices Platform with Distributed Tracing, Circuit Breakers, and Kubernetes

> **Author**: The Hoppy Engineering Team  
> **Topic**: Distributed Systems, Polyglot Persistence, Event-Driven Architecture, Observability, Kubernetes  
> **Repository**: [https://github.com/eyualpha/hoppy](https://github.com/eyualpha/hoppy)  
> **Primary References**: [SRS Baseline](file:///home/eyu/Hoppy/docs/srs.md), [Architecture Baseline](file:///home/eyu/Hoppy/docs/ARCHITECTURE.md), [Architecture Decision Records](file:///home/eyu/Hoppy/docs/adr/README.md)

---

## 📖 Introduction: Beyond the Monolith

When modern applications scale, the monolithic model often fractures along two distinct axes: **operational friction** and **architectural impedance mismatch**. 

In an event and hobby discovery platform like **Hoppy**, different parts of the domain possess fundamentally conflicting operational characteristics:
- **Identity and Event Management** require strict ACID guarantees, serializable concurrency controls to prevent RSVP overbooking, and low-latency geospatial bounding-box indexing.
- **Hobby and Review Catalogs** demand flexible, semi-structured document taxonomies where categories and user-generated tags evolve without schema migration locks.
- **Personalized Recommendations** require scientific linear algebra, vectorization, and matrix operations that are computationally inefficient in JavaScript event loops.
- **Notification Workflows** are asynchronous and burst-heavy, requiring reliable event queues with bounded retries and dead-letter channels that never stall user-facing HTTP transactions.

Attempting to force all these concerns into a single monolithic framework with a shared relational database creates a tightly coupled system where schema migrations lock tables, slow queries exhaust web server worker pools, and a crash in recommendation ranking cascades into a total platform outage.

In this deep-dive article, we break down how we architected and built **Hoppy** — an enterprise-grade, polyglot microservices platform powered by seven decoupled services, polyglot persistence, asynchronous RabbitMQ choreography, full-stack OpenTelemetry observability, resilient circuit breaking, and declarative Kubernetes orchestration.

---

## 🏛️ System Decomposition & The Seven Microservices

Hoppy divides responsibilities strictly according to **Domain-Driven Design (DDD)** bounded contexts. Each microservice is an autonomous deployment unit with its own repository workspace, configuration, and data store:

```
                ┌────────────────────────────────────────────────────────┐
                │          External Traffic / Mobile / Web Clients       │
                └───────────────────────────┬────────────────────────────┘
                                            │ :443 (HTTPS)
                                ┌───────────▼───────────┐
                                │ NGINX Ingress & TLS   │
                                └───────────┬───────────┘
                                            │ :3000 (HTTP)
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
                   [ RabbitMQ Topic Exchange: hoppy_topic_exchange ]
```

### The Seven Specialized Services
1. **API Gateway (`:3000`)**: The sole public entry point. Built with Node.js 20 and Express, it handles centralized JWT authentication, Redis-backed rate limiting, W3C `traceparent` injection, and circuit breakers with curated fallback responses.
2. **User Service (`:4001`)**: Built with Node.js and Prisma ORM on **PostgreSQL** (`hoppy_users`). Manages user credentials (salted bcrypt hashing), interest affinities, and emits registration/update domain events.
3. **Hobby Service (`:4002`)**: Built with Node.js and Mongoose ODM on **MongoDB** (`hoppy_hobbies`). Manages hierarchical taxonomies, dynamic tag indexing, and category structures.
4. **Event Service (`:4003`)**: Built with Node.js and Prisma ORM on **PostgreSQL** (`hoppy_events`). Enforces ACID RSVP ceilings (`maxAttendees`) and runs index-accelerated composite B-tree geospatial queries.
5. **Notification Service (`:4004`)**: Built with Node.js and Mongoose on **MongoDB** (`hoppy_notifications`). Consumes domain events from RabbitMQ and delivers transactional emails (Nodemailer) and in-app alerts with bounded retry guarantees.
6. **Matching Service (`:4005`)**: Built with **Python 3.12, FastAPI, and scikit-learn** backed by **Redis**. Computes TF-IDF vector matrices and cosine similarity scores for user-to-hobby recommendations.
7. **Review Service (`:4006`)**: Built with Node.js and Mongoose on **MongoDB** (`hoppy_reviews`). Collects event and hobby reviews and emits domain events for asynchronous rating updates.

---

## 💾 Polyglot Persistence: Right Tool for the Right Job

A core anti-pattern in microservice architectures is sharing a single relational database across services. Sharing a database violates encapsulation, invites cross-domain SQL joins, and ties all services to a single points of failure.

In Hoppy, we enforced strict **Database-per-Service** ([ADR-002](file:///home/eyu/Hoppy/docs/adr/ADR-002-database-per-service-eventual-consistency.md)):

```
┌─────────────────────────────────┐      ┌─────────────────────────────────┐
│     User & Event Services       │      │   Hobby, Review & Notification  │
│  PostgreSQL (Relational ACID)   │      │      MongoDB (Document Store)   │
├─────────────────────────────────┤      ├─────────────────────────────────┤
│ • Strict schema migrations      │      │ • Dynamic tag arrays & filters  │
│ • ACID concurrency for RSVPs    │      │ • Rapidly evolving taxonomies   │
│ • Composite B-tree Geo index    │      │ • Unstructured notification log │
└─────────────────────────────────┘      └─────────────────────────────────┘
                 │                                        │
                 └───────────────────┬────────────────────┘
                                     ▼
                       ┌───────────────────────────┐
                       │   Matching & Gateway      │
                       │   Redis (Key-Value/RESP)  │
                       ├───────────────────────────┤
                       │ • Sub-2ms vector cache    │
                       │ • Distributed rate limits │
                       │ • Reactive TTL eviction   │
                       └───────────────────────────┘
```

### 1. PostgreSQL: Relational Consistency & Geospatial Indexing
Event RSVPs represent a classic concurrency challenge: if an event has a limit of 15 attendees, and 20 users submit RSVPs simultaneously, how do you prevent overbooking?

In Hoppy's Event Service, PostgreSQL handles this atomically through interactive ACID transactions:
```typescript
await prisma.$transaction(async (tx) => {
  const event = await tx.event.findUnique({
    where: { id: eventId },
    select: { maxAttendees: true, currentAttendees: true },
  });

  if (event.currentAttendees >= event.maxAttendees) {
    throw new ConflictError('Event RSVP ceiling has been reached');
  }

  await tx.rsvp.create({ data: { eventId, userId, status: 'GOING' } });
  await tx.event.update({
    where: { id: eventId },
    data: { currentAttendees: { increment: 1 } },
  });
});
```
Furthermore, Event Service implements an index-accelerated two-stage geospatial query pattern. A composite B-tree index on `(latitude, longitude)` swiftly prunes 100,000 global events down to a localized bounding box in **under 4 milliseconds**, followed by exact Haversine spherical distance calculation.

### 2. MongoDB: Flexible Document Schemas
Hobbies and categories do not fit rigid relational normalization. Hobbies have arbitrary dynamic attributes, nested taxonomies, and changing tag collections. MongoDB allows the Hobby Service to index tag arrays natively:
```javascript
hobbySchema.index({ tags: 1, categoryId: 1 });
hobbySchema.index({ averageRating: -1, popularityScore: -1 });
```

### 3. Redis: High-Speed Vectors & Distributed Rate Limiting
Calculating TF-IDF cosine similarities on every page load consumes excessive CPU cycles. The Python Matching Service caches calculated recommendation vectors in Redis with a 1-hour TTL. Sub-millisecond reads (`< 2ms`) serve subsequent requests instantly, while event-driven consumers invalidate specific user cache keys whenever user profile interests change.

---

## ⚡ Asynchronous Event Choreography with RabbitMQ

To maintain loose coupling, services do not execute direct HTTP mutations against one another. When an event occurs (e.g. an event is created, a user registers, or a review is submitted), the originating service publishes an immutable domain event to RabbitMQ.

### Why RabbitMQ over Apache Kafka?
As articulated in **[ADR-001](file:///home/eyu/Hoppy/docs/adr/ADR-001-rabbitmq-over-kafka.md)**, RabbitMQ is ideal for Hoppy's workload:
- **Granular Topic Routing**: RabbitMQ's topic exchange (`hoppy_topic_exchange`) enables routing keys like `event.created`, `event.cancelled`, `user.registered`, and `review.*` with wildcards (`#` and `*`).
- **Native Dead-Letter Exchanges**: RabbitMQ handles retries and dead-letter routing directly without client-side offset management.
- **Operational Footprint**: Kafka requires distributed commit log maintenance, partition tuning, and significant memory overhead (KRaft or ZooKeeper). RabbitMQ runs leanly with negligible memory overhead under our $O(10^4)$ to $O(10^5)$ events/day profile.

### The Bounded Consumer Retry & Dead-Letter Protocol
In distributed systems, consumers fail. Temporary network hiccups or database locks must be retried, but a **poison pill** (a malformed or unprocessable payload) must never be allowed to infinitely crash the consumer and block the queue.

Hoppy enforces a strict **Bounded Retry Protocol**:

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
          └──────►(Admin Replay API: POST /internal/replay-dlq)
```

1. Each failure increments the message header `x-retry-count`.
2. Messages are delayed via exponential backoff with jitter:
   $$\text{Delay}(n) = \min(1000\text{ms} \times 2^n + \text{jitter}, 30000\text{ms})$$
3. On the 4th consecutive failure, the message is `nack`'d with `requeue=false`.
4. RabbitMQ routes the message directly into `hoppy_dlx` and onto `dead_letter_q`.
5. Engineers can inspect the failed message and invoke `POST /internal/replay-dlq` to re-inject messages once bugs are resolved.

---

## 🛡️ Zero Cascading Failures: Circuit Breakers & Curated Fallbacks

In a microservice network, downstream latency is lethal. If Service A makes an HTTP call to Service B, and Service B hangs for 30 seconds due to database lock contention, Service A's worker threads become blocked. Rapid incoming traffic exhausts Service A's connection pool, causing Service A to crash and bringing down the entire platform.

To eliminate this vulnerability, all inter-service communications in Hoppy are wrapped with the **Circuit Breaker Pattern** using `opossum` and `@hoppy/shared`'s `ResilientHttpClient`:

```
                 ┌──────────────────────────┐
                 │       CLOSED (0)         │
                 │  Normal traffic passing  │
                 └─────────────┬────────────┘
                               │ Error rate > 50%
                               │ across 5 calls
                               ▼
 ┌──────────────────────────────────────────┐
 │                OPEN (2)                  │
 │ Fast-fail immediately without HTTP call  │
 │ Return Curated Fallback or Instant 503   │
 └─────────────────────┬────────────────────┘
                       │ resetTimeout (cooldown)
                       ▼
                 ┌──────────────────────────┐
                 │      HALF_OPEN (1)       │
                 │ Send trial probe canary  │
                 └─────────────┬────────────┘
                   Success? ───┴─── Failed? ───► Return to OPEN
                      │
                      ▼
               Return to CLOSED
```

### Real-Time Metric Instrumentation
Every circuit breaker exposes its state directly to Prometheus via the `circuit_breaker_state` gauge:
- `0`: **CLOSED** (healthy, upstream calls active)
- `1`: **HALF_OPEN** (trial probes active)
- `2`: **OPEN** (tripped, failing fast)

### Graceful Fallback Catalog
When the Matching Service circuit trips open, the API Gateway does not display a generic error. Instead, it serves a pre-computed catalog of **curated popular hobbies**:
```json
{
  "userId": "usr-demo-001",
  "recommendations": [
    { "hobbyId": "curated-hiking", "name": "Hiking & Trekking", "score": 1.0 },
    { "hobbyId": "curated-photography", "name": "Photography", "score": 0.95 },
    { "hobbyId": "curated-cooking", "name": "Culinary Arts & Cooking", "score": 0.9 }
  ],
  "cached": false,
  "fallback": true
}
```
The client receives a valid recommendation payload in **1.2ms** with a `fallback: true` flag, guaranteeing that downstream machine learning outages never compromise user onboarding.

---

## 🔍 Full-Stack Distributed Tracing with OpenTelemetry & Jaeger

Tracing a request that spans multiple HTTP hops and an asynchronous AMQP message broker is traditionally difficult. Hoppy implements the **W3C Distributed Tracing Standard**:

1. **Root Span Creation**: The API Gateway intercepts the request. If an incoming `traceparent` header is absent, it generates a new trace ID:
   ```
   traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
   ```
2. **Context Propagation**: The Gateway passes the `traceparent` and an `x-correlation-id` to the downstream Event Service.
3. **AMQP Header Injection**: When Event Service publishes `event.created` to RabbitMQ, the domain envelope explicitly includes the trace context.
4. **Consumer Span Resumption**: When Notification Service and Matching Service consume the event, the consumer middleware extracts `traceparent` and resumes the span.

### The Unified Trace Graph in Jaeger

```
[api-gateway] HTTP POST /api/events (18.4ms)
  └── [event-service] HTTP POST /api/events (14.1ms)
        ├── [postgres] INSERT INTO events (3.2ms)
        └── [rabbitmq] publish event.created (1.1ms)
              ├── [notification-service] consume event.created (6.8ms) [ASYNC]
              │     └── [mongo] notifications.insertOne (2.1ms)
              └── [matching-service] consume event.created (8.5ms) [ASYNC]
                    └── [redis] DEL recommendations:usr-demo-001:cache (0.8ms)
```

In Jaeger UI (`http://localhost:16686`), engineers can visualize the complete synchronous and asynchronous lifecycle of any business transaction with a single search.

---

## 🧠 Personalized Recommendations: Python 3.12, FastAPI & scikit-learn

Personalized hobby recommendations require comparing high-dimensional text descriptions, category taxonomies, and user interest vectors.

While Node.js is great for asynchronous I/O, Python reigns supreme for machine learning. We built the **Matching Service** in Python 3.12 using FastAPI and scikit-learn:

### 1. Vectorization & Cosine Similarity
The service constructs a TF-IDF matrix over all active catalog hobbies. When calculating recommendations for a user:
1. User interest tags and historical affinities are vectorized into the same TF-IDF feature space:
   $$\vec{u} = \text{TF-IDF}(\text{User Interests})$$
2. The cosine similarity is computed between $\vec{u}$ and every hobby vector $\vec{h}_i$:
   $$\text{similarity}(\vec{u}, \vec{h}_i) = \frac{\vec{u} \cdot \vec{h}_i}{\|\vec{u}\| \|\vec{h}_i\|}$$
3. Hobbies are ranked by descending similarity score and filtered against user preferences.

### 2. Performance Comparison: Cold vs Hot Cache
- **Cold Cache (Full Matrix Calculation)**: ~42ms execution time.
- **Hot Cache (Redis Hash Read)**: **1.5ms execution time (96.4% latency reduction)**.

---

## ☸️ Production Kubernetes Orchestration & Continuous Delivery

Hoppy is packaged with complete, production-grade declarative Kubernetes manifests in `infra/k8s/`:

```
infra/k8s/
├── namespace.yaml                  # hoppy-prod namespace
├── configmaps/app-config.yaml      # Environment variables & URLs
├── secrets/app-secrets.yaml        # Encrypted credentials & tokens
├── statefulsets/                   # Persistent backing datastores
│   ├── postgres.yaml               # PostgreSQL StatefulSet with PV/PVC
│   ├── mongo.yaml                  # MongoDB StatefulSet with PV/PVC
│   ├── redis.yaml                  # Redis StatefulSet with PV/PVC
│   └── rabbitmq.yaml               # RabbitMQ StatefulSet with PV/PVC
├── deployments/                    # Seven stateless microservice deployments
│   ├── api-gateway.yaml
│   ├── user-service.yaml
│   ├── hobby-service.yaml
│   ├── event-service.yaml
│   ├── notification-service.yaml
│   ├── matching-service.yaml
│   └── review-service.yaml
├── services/                       # ClusterIP service abstractions
├── ingress/ingress.yaml            # NGINX Ingress with TLS & rate limiting
└── hpa/                            # Horizontal Pod Autoscalers
    ├── event-service-hpa.yaml      # Scales 2–10 replicas at 70% CPU
    └── user-service-hpa.yaml       # Scales 2–6 replicas at 75% CPU
```

### Automated Immutable Deployments (`scripts/deploy-k8s.sh`)
Deployments are strictly governed by **[ADR-006](file:///home/eyu/Hoppy/docs/adr/ADR-006-immutable-releases-vulnerability-scanning-and-rollback.md)**:
1. Every release is built as a multi-stage Docker image and tagged with the immutable **git commit SHA** (`ghcr.io/eyualpha/hoppy-service:c45f89a`).
2. Images are scanned with **Trivy**. Fixable `CRITICAL` vulnerabilities abort the CI/CD pipeline immediately.
3. `deploy-k8s.sh` updates Kubernetes deployments and initiates a zero-downtime rolling update (`maxUnavailable: 0`, `maxSurge: 1`).
4. If a rollout fails health check probes within 180 seconds, the script automatically triggers `kubectl rollout undo` to preserve 100% cluster uptime.

---

## 📊 Empirical Benchmarks: Proving Our Claims

Rather than relying on theoretical vendor claims, every architectural SLA in Hoppy was measured with automated benchmark suites located in `docs/benchmarks/`:

### 1. Gateway Read Latency (p95 < 150ms Target)
- **Methodology**: 1,000 HTTP requests across 25 concurrent clients executing read-heavy catalog routes with keep-alive connection pooling.
- **Measured Result**: **9.40 ms (p95)** and **3.25 ms (mean)**.
- **Margin**: **93.7% faster** than the SLA ceiling ([Benchmark Report](file:///home/eyu/Hoppy/docs/benchmarks/gateway-read-p95-profile.md)).

### 2. Geospatial Query Performance (Execution < 250ms on 100k Events Target)
- **Methodology**: 100,000 synthetic events seeded into PostgreSQL with metropolitan clustering. Executed 20 multi-radius queries.
- **Measured Result**: **3.65 ms (mean)** and **8.74 ms (max)**.
- **Margin**: **96.5% faster** than the SLA ceiling ([Benchmark Report](file:///home/eyu/Hoppy/docs/benchmarks/geospatial-100k-benchmark.md)).

### 3. Gateway Sustained Throughput ($\ge$ 1,500 RPS on 2-Node Cluster Target)
- **Methodology**: 50 concurrent persistent HTTP connections targeting a 2-node API Gateway cluster.
- **Measured Result**: **1,584.44 RPS sustained** with zero RSS memory leaks over 10,000 requests ([Benchmark Report](file:///home/eyu/Hoppy/docs/benchmarks/gateway-1500rps-cluster-report.md)).

---

## 🎓 Lessons Learned & Architectural Trade-offs

Building a production-ready polyglot microservices platform yields critical engineering insights:

1. **Resilience Must Be Proactive**: Don't wait for production incidents to discover thread pool exhaustion. Implement circuit breakers, aggressive timeouts, and graceful fallbacks on day one.
2. **Context Propagation Is Non-Negotiable**: Without W3C `traceparent` headers traversing your message queues, debugging asynchronous choreography in production becomes guesswork.
3. **Choose the Right Tool for the Domain**: Sticking exclusively to a single language or single database limits your architecture. Polyglot microservices allow you to exploit the natural strengths of each technology — Node.js for rapid I/O, Python for machine learning, PostgreSQL for ACID guarantees, MongoDB for polymorphic schemas, and Redis for ultra-low latency.

---

## 🏁 Try the Interactive 5-Minute Demo

You can explore and verify all the patterns discussed in this article in under 5 minutes:

```bash
# Clone the repository
git clone https://github.com/eyualpha/hoppy.git
cd hoppy

# Run the automated demo walkthrough
./scripts/demo-walkthrough.sh --dry-run
```

For the step-by-step interview presentation guide, check out:
- **[5-Minute Technical Demo Guide](file:///home/eyu/Hoppy/docs/portfolio/5-minute-demo.md)**
- **[Authoritative Architecture Documentation](file:///home/eyu/Hoppy/docs/ARCHITECTURE.md)**
- **[Architecture Decision Records Index](file:///home/eyu/Hoppy/docs/adr/README.md)**
