# 🎙️ Hoppy Platform — 5-Minute Technical Demo & System Design Interview Guide

> **Audience**: Principal Engineers, Hiring Managers, System Architects, and Technical Interviewers  
> **Duration**: Exactly 5 Minutes  
> **Source Automation Script**: [`scripts/demo-walkthrough.sh`](file:///home/eyu/Hoppy/scripts/demo-walkthrough.sh)  
> **Repository Root**: [`README.md`](file:///home/eyu/Hoppy/README.md)  
> **Architecture Reference**: [`docs/ARCHITECTURE.md`](file:///home/eyu/Hoppy/docs/ARCHITECTURE.md)

---

## 🎯 Executive Summary & Presenter Objectives

This guide provides an end-to-end, reproducible script for presenting the **Hoppy Microservices Platform** during portfolio reviews and system design interviews. In 5 minutes, you demonstrate that Hoppy is not a superficial toy project, but an **enterprise-grade distributed platform** engineered with:

1. **True Polyglot Architecture**: 6 Node.js 20 TypeScript services paired with a high-performance Python 3.12 FastAPI recommendation engine.
2. **Strict Database-per-Service Isolation**: Decoupled PostgreSQL (relational ACID), MongoDB (dynamic document schemas), and Redis (vector & rate-limit caching).
3. **Cross-Boundary Distributed Tracing**: End-to-end W3C `traceparent` propagation across synchronous HTTP REST and asynchronous RabbitMQ event streams.
4. **Resilient Circuit Breaking**: Zero cascading failures, non-blocking fail-fast execution, and curated catalog fallbacks using `opossum` and Prometheus gauges.
5. **Polyglot Event-Driven Cache Invalidation**: Asynchronous domain events triggering immediate Redis cache evictions to maintain recommendation freshness.

---

## ⏱️ Minute-by-Minute Demo Flow

```
 0:00 ──────────────── 1:00 ─────────────── 2:15 ─────────────── 3:30 ─────────────── 4:30 ──────── 5:00
┌──────────────────────────┬───────────────────┬───────────────────┬───────────────────┬────────────────┐
│ Architecture & Topology  │ Sync/Async Traces │  Circuit Breakers │ Python ML & Redis │ K8s & Rollout  │
│ 7 Services & Polyglot DB │ Gateway ➔ AMQP    │  CLOSED ➔ OPEN    │ TF-IDF & Cache Hit│ HPA & Ingress  │
└──────────────────────────┴───────────────────┴───────────────────┴───────────────────┴────────────────┘
```

---

### Minute 0:00 – 1:00: Platform Architecture & Domain Boundaries

#### Presenter Talking Track
> *"Hoppy is an event and hobby discovery platform built as seven decoupled microservices. Rather than a monolithic database, every service strictly owns its persistence layer: User and Event services run on PostgreSQL using Prisma for strict relational integrity, Hobby, Review, and Notification services run on MongoDB for schema flexibility, and the Python Matching Service leverages Redis for high-speed vector scoring. All external traffic enters through our Express.js API Gateway on port 3000, while asynchronous choreography flows through RabbitMQ topic exchanges."*

#### Visual / Screen Action
1. Open the [Root README Architecture Diagram](file:///home/eyu/Hoppy/README.md#-architectural-overview).
2. Point out the collision-free network allocation: Gateway on `:3000`, microservices on `:4001`–`:4006`, Grafana on `:3001`, and Jaeger on `:16686`.
3. Highlight that no service connects directly to another service's database.

---

### Minute 1:00 – 2:15: End-to-End Distributed Tracing Across Sync & Async Boundaries

#### Presenter Talking Track
> *"One of the hardest challenges in distributed microservices is tracing a request across both synchronous HTTP calls and asynchronous message brokers. Let's create an event through the API Gateway and watch OpenTelemetry propagate context transparently into RabbitMQ."*

#### Terminal Execution
Execute Step 1 of the automated walkthrough:

```bash
./scripts/demo-walkthrough.sh --dry-run
```

Or trigger manually with `curl`:

```bash
curl -i -X POST http://localhost:3000/api/events \
  -H "Content-Type: application/json" \
  -H "traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01" \
  -H "x-correlation-id: req-demo-trace-101" \
  -d '{
    "title": "Weekend Bouldering Meetup",
    "description": "Indoor climbing and bouldering session",
    "hobbyId": "654321000000000000000001",
    "organizerId": "usr-demo-001",
    "latitude": 37.7749,
    "longitude": -122.4194,
    "maxAttendees": 15,
    "startTime": "2026-12-01T10:00:00Z",
    "endTime": "2026-12-01T13:00:00Z"
  }'
```

#### What Happens Under the Hood
1. **API Gateway (`:3000`)**: Stamps the request with `x-correlation-id` and W3C `traceparent`, checks rate limits, and proxies to `event-service`.
2. **Event Service (`:4003`)**: Validates the payload, writes the event inside an ACID transaction to PostgreSQL (`hoppy_events`), and publishes a domain event to RabbitMQ:
   ```json
   {
     "eventId": "evt-msg-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
     "eventType": "event.created",
     "version": 1,
     "timestamp": "2026-11-24T15:00:00.120Z",
     "traceparent": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
     "correlationId": "req-demo-trace-101",
     "data": { "eventId": "evt-bouldering-8842", "organizerId": "usr-demo-001" }
   }
   ```
3. **Notification Service (`:4004`)**: Consumer consumes from `notification_events_q`, extracts the embedded `traceparent`, and links its internal MongoDB notification insert span to the original root span.
4. **Matching Service (`:4005`)**: Consumer consumes from `matching_events_q` and invalidates cached user recommendation vectors.

#### Visualizing in Jaeger UI
Open [http://localhost:16686](http://localhost:16686) $\to$ Search for Trace `4bf92f3577b34da6a3ce929d0e0e4736`:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ [api-gateway] HTTP POST /api/events (18.4ms)                                          │
│   └── [event-service] HTTP POST /api/events (14.1ms)                                   │
│         ├── [postgres] INSERT INTO events (3.2ms)                                      │
│         └── [rabbitmq] publish event.created (1.1ms)                                   │
│               ├── [notification-service] consume event.created (6.8ms) [ASYNC]         │
│               │     └── [mongo] notifications.insertOne (2.1ms)                         │
│               └── [matching-service] consume event.created (8.5ms) [ASYNC]             │
│                     └── [redis] DEL recommendations:usr-demo-001:cache (0.8ms)         │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

> **Key Talking Point**: *"Notice that the asynchronous RabbitMQ consumers appear as linked child spans of the original HTTP request in Jaeger. Even though the HTTP client disconnected after 18 milliseconds, the entire downstream async lifecycle remains fully observable."*

---

### Minute 2:15 – 3:30: Circuit Breaker State Transitions, Resilience & Graceful Fallback

#### Presenter Talking Track
> *"In a distributed system, a slow or dying downstream service is more dangerous than a dead one because socket threads pool up and crash the upstream caller. Let's look at how Hoppy protects itself using the Circuit Breaker pattern with `opossum` and Prometheus gauges."*

#### Terminal Execution & Evidence
1. **Show Initial State (`CLOSED = 0`)**:
   ```bash
   curl -s http://localhost:3000/metrics | grep 'circuit_breaker_state'
   # Output: circuit_breaker_state{service="api-gateway",operation="matching-recommendations"} 0
   ```
2. **Trigger Downstream Failure**:
   Simulate a Matching Service failure (or stop the container):
   ```bash
   # Send 5 failing requests to trigger the 50% errorThreshold
   for i in {1..5}; do curl -s http://localhost:3000/api/recommendations/simulate-failure > /dev/null; done
   ```
3. **Show Circuit Breaker Tripped (`OPEN = 2`)**:
   ```bash
   curl -s http://localhost:3000/metrics | grep 'circuit_breaker_state'
   # Output: circuit_breaker_state{service="api-gateway",operation="matching-recommendations"} 2
   ```
4. **Verify Non-Blocking Graceful Fallback**:
   Query recommendations while the circuit is `OPEN`:
   ```bash
   curl -s http://localhost:3000/api/recommendations/usr-demo-001 | jq .
   ```
   **Response (Served in 1.2ms without waiting for timeouts)**:
   ```json
   {
     "userId": "usr-demo-001",
     "recommendations": [
       { "hobbyId": "curated-hiking", "name": "Hiking & Trekking", "score": 1.0, "tags": ["outdoors", "fitness"] },
       { "hobbyId": "curated-photography", "name": "Photography", "score": 0.95, "tags": ["creative", "visual"] },
       { "hobbyId": "curated-cooking", "name": "Culinary Arts & Cooking", "score": 0.9, "tags": ["food", "lifestyle"] }
     ],
     "cached": false,
     "fallback": true
   }
   ```
5. **Show Automatic Cooldown & Recovery**:
   After the reset timeout (cooldown probe), the breaker enters `HALF_OPEN (1)`. When the canary request succeeds, it returns to `CLOSED (0)`.

> **Key Talking Point**: *"Rather than displaying an error page or timing out after 30 seconds, the API Gateway immediately serves a curated fallback catalog in 1.2ms with `fallback: true`. Downstream outages never degrade upstream client availability."*

---

### Minute 3:30 – 4:30: Python Matching Engine, TF-IDF Vectorization & Redis Caching

#### Presenter Talking Track
> *"For personalized recommendations, Node.js is not ideal for heavy linear algebra. We built the Matching Service in Python 3.12 using FastAPI, scikit-learn, and Redis. It vectorizes user interests using TF-IDF and computes cosine similarity against our hobby catalog."*

#### Live Execution & Measurements

1. **First Request: Cold Cache / Fresh Computation (Cache MISS)**:
   ```bash
   curl -s -w "\nTime: %{time_total}s\n" http://localhost:4005/api/recommendations/usr-demo-climbing
   ```
   - **Status**: `cached: false`
   - **Execution Time**: `~42 ms`
   - **Operation**: Computes TF-IDF vector matrix across 100+ hobbies, sorts by cosine similarity, and caches result in Redis (`SETEX recommendations:usr-demo-climbing:cache 3600 <payload>`).

2. **Second Request: Hot Cache (Cache HIT)**:
   ```bash
   curl -s -w "\nTime: %{time_total}s\n" http://localhost:4005/api/recommendations/usr-demo-climbing
   ```
   - **Status**: `cached: true`
   - **Execution Time**: **`1.5 ms`** (**96.4% latency reduction**)

3. **Event-Driven Cache Invalidation**:
   When the user updates their interests in User Service, User Service publishes `user.updated` to RabbitMQ. The Python Matching Service consumer receives the event and executes `DEL recommendations:usr-demo-climbing:cache`.
   - The subsequent query automatically re-computes with the fresh interests, maintaining zero stale data.

---

### Minute 4:30 – 5:00: Kubernetes Deployment, Autoscaling (HPA) & Production Readiness

#### Presenter Talking Track
> *"Finally, everything is deployable to Kubernetes using declarative manifests in `infra/k8s`. We have automated canary deployments, HPA autoscaling, and Trivy security scanning."*

#### Quick Terminal Demonstration
```bash
# 1. Manifest static validation
python3 scripts/validate-k8s-manifests.py

# 2. Automated rollout script execution
./scripts/deploy-k8s.sh --dry-run
```

#### Highlights
- **Zero-Downtime Rolling Updates**: Configured with `maxUnavailable: 0` and `maxSurge: 1`.
- **Horizontal Pod Autoscaling**:
  - `event-service`: Scales from 2 to 10 replicas at 70% CPU.
  - `user-service`: Scales from 2 to 6 replicas at 75% CPU.
- **Security Posture**: Non-root container execution (`USER hoppy`, UID 1001), read-only root filesystems where applicable, and zero fixable `CRITICAL` vulnerabilities in Trivy scans.

---

## 💡 System Design Interview Q&A (Deep-Dive Defenses)

When interviewers dig into your architecture, use these battle-tested responses:

### Q1: "Why did you choose RabbitMQ over Apache Kafka?"
> **Answer**: *"We evaluated both in [ADR-001](file:///home/eyu/Hoppy/docs/adr/ADR-001-rabbitmq-over-kafka.md). Hoppy's primary need is flexible, fine-grained event routing based on topics (e.g. `event.*`, `user.registered`, `review.created`) across seven services, with native dead-letter exchanges and bounded retries. RabbitMQ operates as a smart broker with lean consumers and negligible memory overhead under our expected volume of $O(10^4)$ events/day. Kafka is an immutable distributed commit log designed for high-throughput stream ingestion ($>100k$ events/sec) with client-managed partition offsets and significant operational weight (ZooKeeper/KRaft). RabbitMQ gave us exact topic routing and dead-lettering out-of-the-box without Kafka's operational complexity."*

### Q2: "How do you guarantee ACID consistency and prevent overbooking in Event RSVPs?"
> **Answer**: *"Event RSVPs are strictly managed by PostgreSQL in `event-service`. When a user attempts to RSVP, we run an explicit serializable or row-level locked transaction (`SELECT ... FOR UPDATE` or Prisma interactive transaction). The query verifies that `currentAttendees < maxAttendees` before inserting the RSVP record and incrementing the counter atomically in the same transaction. If the ceiling is reached, the transaction aborts with a 409 Conflict. We deliberately chose PostgreSQL over MongoDB for Event Service specifically because eventual consistency in RSVP limits leads to overbooking race conditions."*

### Q3: "How does eventual consistency work when updating ratings via Review Service?"
> **Answer**: *"As documented in [ADR-002](file:///home/eyu/Hoppy/docs/adr/ADR-002-database-per-service-eventual-consistency.md), Review Service writes the new review to its own MongoDB collection and emits a `review.created` domain event to RabbitMQ. Both Event Service and Hobby Service bind dedicated queues to this event. When received, their consumers update running rating aggregates (`averageRating`, `reviewCount`) locally. The window of inconsistency is typically under 150 milliseconds. This decouples review creation from event reads, meaning Review Service can undergo maintenance without impacting event discovery."*

### Q4: "How do you handle poison pill messages in event consumers?"
> **Answer**: *"All consumers implement our standardized Bounded Retry Protocol (see [docs/ARCHITECTURE.md](file:///home/eyu/Hoppy/docs/ARCHITECTURE.md)). When a consumer encounters an unhandled exception, it increments the `x-retry-count` header and republishes the message to a delayed retry queue with exponential backoff. If the retry count reaches 3, the consumer issues `nack(message, false, false)` (`requeue=false`). RabbitMQ automatically shunts the poison pill to `hoppy_dlx` and holds it in `dead_letter_q`. This guarantees that bad messages never poison or block legitimate traffic. Operational teams can inspect the payload and invoke `POST /internal/replay-dlq` to re-inject messages once bugs are resolved."*

### Q5: "What are the trade-offs of an Express.js API Gateway vs Kong or Envoy?"
> **Answer**: *"We addressed this in [ADR-003](file:///home/eyu/Hoppy/docs/adr/ADR-003-custom-express-gateway-vs-kong.md). We chose a custom Express.js Gateway for our application tier because it allowed us to write custom, typed fallback logic (like serving our curated hobby catalog when the ML service trips), native OpenTelemetry span injection, and shared TypeScript contracts with zero proxy configuration latency. For extreme edge traffic, we deploy NGINX Ingress Controller in front of the Gateway for TLS termination, connection pooling, and DDoS rate limiting. This two-tier hybrid model gives us high-performance C-based edge ingress alongside application-aware Node.js routing."*

---

## 🛠️ Verification Checklist for Presenters

Before entering an interview or live recording, verify your environment:

- [ ] Docker daemon is running (`docker info`).
- [ ] `./scripts/demo-walkthrough.sh --dry-run` executes with zero errors.
- [ ] Jaeger UI opens on `http://localhost:16686`.
- [ ] Prometheus scrape targets are all UP on `http://localhost:9090/targets`.
- [ ] Grafana dashboard displays clean panels on `http://localhost:3001`.
- [ ] Python Matching Service tests pass: `cd services/matching-service && pytest`.
- [ ] Kubernetes manifests validate: `python3 scripts/validate-k8s-manifests.py`.
