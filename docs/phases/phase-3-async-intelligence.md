# Phase 3 — Async & Intelligence (Weeks 5–6)

> **Goal**: Implement asynchronous event-driven consumers, dead-letter error handling, eventual consistency across boundaries, and introduce a polyglot **Matching Service** written in **Python (FastAPI + scikit-learn)** alongside the **Notification Service** and **Review Service**.

---

## 📋 Objectives & Learning Milestones

- [ ] **Event-Driven Architecture (EDA)**: Fully decoupled pub/sub message processing with RabbitMQ.
- [ ] **Dead Letter Exchange (DLX)**: Retries, exponential backoff, and poison message isolation.
- [ ] **Polyglot Service Integration**: Integrating Python (FastAPI, Redis, NumPy/scikit-learn) with TypeScript services via contracts and message queues.
- [ ] **Eventual Consistency Patterns**: Propagating review ratings to calculate denormalized aggregates across relational and document stores without distributed transactions.

---

## 🏗️ RabbitMQ Topology & Event Pipeline

```mermaid
flowchart LR
    subgraph Producers
        US["User Service"]
        ES["Event Service"]
        RS["Review Service"]
    end

    EX["hoppy_topic_exchange\n(topic)"]
    
    US -- "user.registered" --> EX
    ES -- "event.created\nevent.cancelled" --> EX
    RS -- "review.created" --> EX

    subgraph Queues
        NQ["notification_events_q"]
        MQ["matching_events_q"]
        EQ["event_updates_q"]
        HQ["hobby_updates_q"]
    end

    EX -- "event.*, user.registered" --> NQ
    EX -- "user.registered, review.created" --> MQ
    EX -- "review.created" --> EQ
    EX -- "review.created" --> HQ

    DLX["hoppy_dlx\n(fanout)"]
    DLQ_GLOBAL["dead_letter_q\n(platform ops)"]
    DLQ_SVC["notification_dlq\n(service triage)"]
    RETRY_Q["notification_events_q.retry\n(TTL backoff)"]

    NQ -- "failure: retryCount < 3" --> RETRY_Q
    RETRY_Q -. "TTL expired: direct DLX" .-> NQ
    NQ -. "max retries >= 3" .-> DLX
    DLX --> DLQ_GLOBAL
    DLX --> DLQ_SVC

    subgraph Consumers
        NS["Notification Service"]
        MS["Matching Service (Python)"]
        ES_C["Event Service Consumer"]
        HS_C["Hobby Service Consumer"]
    end

    NQ --> NS
    MQ --> MS
    EQ --> ES_C
    HQ --> HS_C
```

---

## 1. Notification Service (TypeScript + RabbitMQ + Nodemailer)

Handles in-app notification persistence and transactional email dispatch.

### Directory Structure
```
services/notification-service/
├── src/
│   ├── channels/             # email.channel.ts, in-app.channel.ts
│   ├── consumers/            # event.consumer.ts, user.consumer.ts
│   ├── models/               # Notification.ts (MongoDB)
│   ├── templates/            # welcome.hbs, event-cancelled.hbs
│   ├── routes/               # notification.routes.ts
│   └── index.ts
├── Dockerfile
└── package.json
```

### In-App Notification Model (`src/models/Notification.ts`)
```typescript
import { Schema, model, Document } from 'mongoose';

export interface INotification extends Document {
  userId: string;
  type: 'EVENT_REMINDER' | 'EVENT_CANCELLED' | 'NEW_RECOMMENDATION' | 'WELCOME';
  title: string;
  message: string;
  isRead: boolean;
  metadata?: Record<string, any>;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    userId: { type: String, required: true, index: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    isRead: { type: Boolean, default: false },
    metadata: { type: Schema.Types.Mixed }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const Notification = model<INotification>('Notification', NotificationSchema);
```

### RabbitMQ Consumer with Dead Letter Exchange & Isolated Retries

> [!IMPORTANT]
> **Retry Isolation & Header Reconciliation**:
> Re-publishing retries directly to `hoppy_topic_exchange` with original routing keys is an anti-pattern because it rebroadcasts duplicate events to unrelated subscribers (such as `matching_events_q`).
> The production implementation uses a dedicated direct retry exchange and queue (`notification_events_q.retry`) with per-message TTL (`expiration`) and dead-lettering back to the main queue. Retries are strictly isolated to `notification_events_q`.
>
> **Header & DLQ Reconciliation**:
> - `x-retry-count` is the deterministic application attempt counter (0 to 3).
> - `x-death` is RabbitMQ's broker-level queue hop audit array.
> - `hoppy_dlx` binds both `dead_letter_q` (platform inspection) and `notification_dlq` (service triage).
> - Full operational procedures, poison message inspection, and replay procedures are documented in [docs/runbooks/dlq-replay-procedure.md](file:///home/eyu/Hoppy/docs/runbooks/dlq-replay-procedure.md).
>
> **Documented Specification Conflict Resolutions**:
> 1. **Organizer vs. RSVP Holders on Cancellation (REQ-NOTIF-001)**:
>    - *Conflict*: The early Phase 3 skeleton illustrated notifying `data.organizerId` only, whereas SRS `REQ-NOTIF-001` mandates creating in-app notifications for all users holding an active RSVP.
>    - *Resolution*: When `event.cancelled` arrives, all active RSVP holders (`GOING` and `MAYBE`) receive attendee notifications (`role: attendee`) with `isRead: false` and event reason metadata. The organizer also receives an organizer confirmation notification (`role: organizer`). If the organizer is also an attendee, idempotency ensures they receive a single notification.
>    - *Database Isolation*: Recipient discovery strictly respects the database-per-service boundary. Active RSVP holders are discovered either from the enriched domain event contract (`attendees?: Array<{ userId, status }>`) or via Event Service's REST API (`GET /api/events/:id/rsvps?status=GOING`). Notification Service never connects to PostgreSQL.
> 2. **`event.created` Email Trigger Discrepancy (PROJECT.md)**:
>    - *Conflict*: PROJECT.md listed `consume event.created → send email to RSVPd users`. At creation time, an event has 0 attendees, making emailing RSVP'd users chronologically impossible.
>    - *Resolution*: RSVP alert notifications trigger on `event.cancelled` (and future schedule updates). Future `event.created` consumer behavior is reserved for interest/tag-based recommendation discovery (alerting users whose preferences match the new event's hobby) once the Matching Service is operational.
> 3. **Push & Reminder Triggers**:
>    - *Status*: Schema enum values `EVENT_REMINDER` and `NEW_RECOMMENDATION` are preserved. Automated 24h cron reminders and mobile push notification delivery remain deferred to a dedicated scheduler and push notification gateway.

```typescript
import { RabbitMQConsumer } from '@hoppy/shared';
import { EmailChannel } from '../channels/email.channel';
import { EventApiClient } from '../clients/event-api.client';
import { Notification } from '../models/Notification';

export class NotificationConsumer {
  private consumer: RabbitMQConsumer;
  private emailChannel = new EmailChannel();
  private eventApiClient = new EventApiClient();

  constructor() {
    this.consumer = new RabbitMQConsumer(console, {
      queueName: 'notification_events_q',
      exchange: 'hoppy_topic_exchange',
      bindings: ['event.*', 'user.registered'],
      dlxExchange: 'hoppy_dlx',
      dlqName: 'dead_letter_q',
      secondaryDlqName: 'notification_dlq',
      maxRetries: 3,
      retryDelayMs: 1000,
      prefetch: 10,
    });

    this.consumer.registerHandler(async (content, msg) => {
      const routingKey = msg.fields.routingKey;
      const data = content?.data || {};

      if (routingKey === 'event.cancelled') {
        const { eventId, organizerId, reason, attendees } = data;

        // Resolve active attendees via event contract or Event Service REST API
        const activeAttendees = (attendees && attendees.length > 0)
          ? attendees.filter((a) => a.status === 'GOING' || a.status === 'MAYBE')
          : await this.eventApiClient.getActiveRsvps(eventId);

        // Notify active RSVP holders (REQ-NOTIF-001)
        for (const attendee of activeAttendees) {
          const exists = await Notification.findOne({
            userId: attendee.userId,
            type: 'EVENT_CANCELLED',
            'metadata.eventId': eventId,
          });
          if (!exists) {
            await Notification.create({
              userId: attendee.userId,
              type: 'EVENT_CANCELLED',
              title: 'Event Cancelled',
              message: `The event you RSVP'd to was marked as cancelled. Reason: ${reason || 'None provided'}`,
              metadata: { eventId, reason, rsvpStatus: attendee.status, role: 'attendee' },
            });
          }
        }

        // Notify organizer confirmation
        const existsOrg = await Notification.findOne({
          userId: organizerId,
          type: 'EVENT_CANCELLED',
          'metadata.eventId': eventId,
        });
        if (!existsOrg) {
          await Notification.create({
            userId: organizerId,
            type: 'EVENT_CANCELLED',
            title: 'Event Cancelled',
            message: `Your event was marked as cancelled. Reason: ${reason || 'None provided'}`,
            metadata: { eventId, reason, role: 'organizer' },
          });
        }
      } else if (routingKey === 'user.registered') {
        const { userId, email, username, interests } = data;

        // Idempotent in-app notification
        let notif = await Notification.findOne({ userId, type: 'WELCOME' });
        if (!notif) {
          notif = await Notification.create({
            userId,
            type: 'WELCOME',
            title: 'Welcome to Hoppy! 🐇',
            message: `Explore hobbies matching your interests: ${(interests || []).join(', ')}`,
            metadata: { userId },
          });
        }

        // Transactional HTML email via SMTP
        if (email && !notif.metadata?.emailSent) {
          await this.emailChannel.sendWelcomeEmail({ username, email, interests });
          await Notification.updateOne(
            { _id: notif._id },
            { $set: { 'metadata.emailSent': true, 'metadata.email': email } },
          );
        }
      }
    });
  }
}
```

---

## 2. Matching Service (Python + FastAPI + scikit-learn + Redis)

The Matching Service is the system's **polyglot component**, using Python for machine learning computations, vector similarity, and Redis for score caching.

### Directory Structure
```
services/matching-service/
├── app/
│   ├── main.py
│   ├── config.py
│   ├── models/
│   │   └── schemas.py
│   ├── services/
│   │   ├── engine.py           # Cosine similarity matcher
│   │   └── redis_store.py      # Cache layer
│   └── consumers/
│       └── event_worker.py     # pika RabbitMQ worker
├── requirements.txt
└── Dockerfile
```

### `requirements.txt`
```text
fastapi==0.111.0
uvicorn[standard]==0.30.1
pydantic==2.7.4
redis==5.0.4
scikit-learn==1.5.0
numpy==1.26.4
pika==1.3.2
```

### Vector Matching Engine (`app/services/engine.py`)
```python
from typing import List, Dict
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

class MatchingEngine:
    def __init__(self):
        self.vectorizer = TfidfVectorizer(stop_words='english')

    def calculate_hobby_matches(
        self, 
        user_interests: List[str], 
        hobbies: List[Dict[str, any]]
    ) -> List[Dict[str, any]]:
        if not user_interests or not hobbies:
            return []

        user_profile_text = " ".join(user_interests)
        hobby_texts = [
            f"{h['name']} {h['description']} {' '.join(h.get('tags', []))}"
            for h in hobbies
        ]

        # Fit & transform corpus (user profile + all hobbies)
        all_docs = [user_profile_text] + hobby_texts
        tfidf_matrix = self.vectorizer.fit_transform(all_docs)

        user_vector = tfidf_matrix[0:1]
        hobby_vectors = tfidf_matrix[1:]

        scores = cosine_similarity(user_vector, hobby_vectors).flatten()

        ranked = []
        for idx, score in enumerate(scores):
            ranked.append({
                "hobbyId": hobbies[idx]["id"],
                "name": hobbies[idx]["name"],
                "score": round(float(score), 4)
            })

        # Sort descending by match score
        ranked.sort(key=lambda x: x["score"], reverse=True)
        return ranked
```

### FastAPI Endpoints (`app/main.py`)
```python
from fastapi import FastAPI, HTTPException, status
from app.models.schemas import RecommendationResponse, RefreshRequest
from app.services.engine import MatchingEngine
from app.services.redis_store import RedisStore
import json

app = FastAPI(title="Hoppy Matching Service", version="1.0.0")
engine = MatchingEngine()
cache = RedisStore()

@app.get("/health")
def health():
    return {"status": "ok", "service": "matching-service"}

@app.get("/api/recommendations/{user_id}/hobbies", response_model=RecommendationResponse)
async def get_hobby_recommendations(user_id: str):
    cached = await cache.get(f"rec:hobbies:{user_id}")
    if cached:
        return {"userId": user_id, "recommendations": json.loads(cached), "cached": True}

    # Fetch user interests & catalog from cache or internal sync API
    interests = await cache.smembers(f"user:interests:{user_id}")
    catalog = await cache.get("catalog:hobbies")

    if not catalog or not interests:
        return {"userId": user_id, "recommendations": [], "cached": False}

    hobbies_data = json.loads(catalog)
    results = engine.calculate_hobby_matches(list(interests), hobbies_data)

    # Cache for 1 hour
    await cache.setex(f"rec:hobbies:{user_id}", 3600, json.dumps(results[:10]))
    return {"userId": user_id, "recommendations": results[:10], "cached": False}
```

### Python Dockerfile (`services/matching-service/Dockerfile`)
```dockerfile
FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 4005

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "4005"]
```

### 2.4 Matching Worker, Refresh Policy & Ranking Signal Policy

#### User Interests Projection & Cache Invalidation
- **`user.registered`**:
  - The worker consumes `user.registered` from `matching_events_q`.
  - Populates string interest tags into Redis set `user:interests:{userId}`.
  - Evicts any existing cached recommendations for that user (`rec:hobbies:{userId}`).
- **`user.updated`**:
  - Replaces the user's interest set in Redis (`user:interests:{userId}`).
  - Evicts `rec:hobbies:{userId}` to ensure stale recommendations are invalidated immediately.
- **Idempotency**:
  - Events are deduplicated by `eventId` in Redis under `processed_events:matching:{eventId}` with a 24-hour TTL.

#### Catalog Loading & Refresh Policy
- **Owning Service Contract**:
  - Matching Service does NOT access MongoDB or any other service's database directly.
  - Hobbies are fetched dynamically via HTTP from Hobby Service (`GET /api/hobbies?limit=100`).
  - Cached in Redis under `catalog:hobbies` with a 300s TTL.
  - Dynamic fallback ensures recommendations work out-of-the-box without manual Redis seeding.
  - Manual on-demand cache refresh is available via `POST /api/recommendations/catalog/refresh`.

#### Role of `event.created` and `review.created` in Matching (Architecture Clarification)
- **Zero Ranking Signal Invention**:
  - Matching recommendation scores are computed purely via TF-IDF vector similarity between user interest tags and hobby catalog descriptions (name, description, tags) per `REQ-MATCH-001` and `REQ-MATCH-002`.
  - `event.created` represents scheduled event instances; it does NOT alter the TF-IDF feature space or weight hobby vectors. The matching worker binds to `event.created` and safely acknowledges it as a no-op.
  - `review.created` is consumed exclusively by Event Service (`averageRating`) and Hobby Service (`popularity`). The Matching Service does NOT distort its cosine similarity matrix with review metrics.

#### Dead-Letter Routing & Bounded Retries
- Queue: `matching_events_q` on exchange `hoppy_topic_exchange`.
- Transient errors retry up to 3 times via `matching_events_retry` queue with exponential backoff.
- Exhausted retries (attempt 4) and unparseable poison messages are routed directly to `hoppy_dlx`, fanning out to `dead_letter_q` and `matching_dlq`.

---

## 3. Review Service & Eventual Consistency Pattern

### Data Model (`services/review-service/src/models/Review.ts`)
```typescript
import { Schema, model, Document } from 'mongoose';

export type TargetType = 'EVENT' | 'HOBBY';

export interface IReview extends Document {
  userId: string;
  targetId: string;
  targetType: TargetType;
  rating: number; // 1 to 5
  title?: string;
  comment: string;
  createdAt: Date;
  updatedAt: Date;
}

const ReviewSchema = new Schema<IReview>(
  {
    userId: { type: String, required: true },
    targetId: { type: String, required: true },
    targetType: { type: String, enum: ['EVENT', 'HOBBY'], required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    title: { type: String, trim: true },
    comment: { type: String, required: true, trim: true }
  },
  { timestamps: true }
);

// Compound unique index resolving multi-tenant entity target namespaces:
// Enforces one review per user per target entity across both EVENT (UUID) and HOBBY (ObjectId/slug)
ReviewSchema.index({ userId: 1, targetId: 1, targetType: 1 }, { unique: true });
ReviewSchema.index({ targetId: 1, targetType: 1 });

export const Review = model<IReview>('Review', ReviewSchema);
```

### Specification Inconsistency Resolutions & Architecture Policies

> [!IMPORTANT]
> **1. Canonical Domain Event Field Naming (`rating` vs `newRating`)**:
> - *Resolution*: In `shared/src/events/index.ts`, `ReviewCreatedPayload` canonically defines `rating: number` (integer 1–5) and `aggregateAvg: number` (running mean float, bounded [1.00, 5.00]).
> - `parseDomainEvent` explicitly asserts `value.data.newRating !== undefined` throws an error. The field representing the new review's rating is strictly `rating`, and event `version` is `1`.
>
> **2. Unique Index & `targetType` Inclusion**:
> - *Problem*: The early Phase 3 sketch indexed `{ targetId: 1, userId: 1 }`, omitting `targetType`.
> - *Resolution*: Targets in Hoppy belong to two distinct persistence backends: `EVENT` (Postgres UUIDs) and `HOBBY` (MongoDB ObjectIds/slugs). A composite tuple `(userId, targetId, targetType)` is indexed as unique. This guarantees referential clarity, allows users to review both an event and a hobby if IDs ever collided, and aligns with Mongoose unique constraint enforcement (yielding HTTP 409 Conflict on duplicates).
>
> **3. Target-Validation Policy**:
> - *Perimeter Format Validation*: Review Service validates incoming request payloads syntactically and structurally:
>   - `targetType` must be strictly `'EVENT'` or `'HOBBY'`.
>   - For `EVENT`, `targetId` must conform to standard UUID v4 format.
>   - For `HOBBY`, `targetId` must conform to standard MongoDB ObjectId (24 hex characters) or alphanumeric slug format.
> - *Microservice Autonomy & Eventual Consistency*: Review Service does NOT issue synchronous HTTP RPC calls across service boundaries to verify entity existence in Event Service or Hobby Service at write time. Synchronous coupling introduces latency, tight coupling, and availability bottlenecks. Instead, Review Service persists the review and outbox event atomically and emits `review.created`. Downstream services (`event-service` and `hobby-service`) consume `review.created` asynchronously to update their local aggregate projections (`averageRating` and `popularity`).
>
> **4. Statistical Aggregation Contract**:
> - Endpoints `GET /api/reviews/stats?targetId={id}&targetType={type}` and `GET /api/reviews/{targetId}/stats` compute:
>   - `mean`: average rating rounded to 2 decimal places (or 0 if no reviews).
>   - `totalCount`: total number of reviews for that target.
>   - `distribution`: object with integer counts per star rating `{ 1: n, 2: n, 3: n, 4: n, 5: n }`.

### Eventual Consistency Sync Workflow
When a review is created in `review-service`:
1. Save `Review` and a `review.created` envelope in the same MongoDB outbox collection (`OutboxEvent`).
2. Publish the pending event with the shared confirmed publisher; use `{ targetId, targetType, rating, aggregateAvg }`.
3. If immediate publishing fails, the background `OutboxDispatcher` reliably retries unpublished events.
4. **Event Service Consumer (`event_updates_q`)**: Listens to `review.created`. Respecting the Database-per-Service isolation principle (SRS §2.5), it never queries Review Service's database for `AVG(rating)`. Instead, it applies the Review-owned aggregate contract `aggregateAvg` directly to the matching `Event` in PostgreSQL. To guarantee monotonic snapshot ordering, the consumer verifies that incoming event timestamps are newer than any previously applied review snapshot for that target, preventing out-of-order older messages from regressing the running mean.
5. **Hobby Service Consumer (`hobby_updates_q`)**: Listens to `review.created`. It applies the phase-guide rating-times-two rule (`popularity = popularity + (rating * 2)`) to the matching `Hobby` in MongoDB. Because additive adjustments are sensitive to redelivery, the consumer persists processed event IDs in `ProcessedReviewEvent` to ensure strict idempotency and prevent double-counting upon consumer restarts or retries.

The code below illustrates the envelope fields only; direct publishing after saving the
review is not a delivery guarantee. The production Review Service must persist its
outbox row atomically with the review before using the shared publisher.

```typescript
// Review Service controller snippet
export async function createReview(req: Request, res: Response) {
  const review = await Review.create({
    userId: req.user.id,
    targetId: req.body.targetId,
    targetType: req.body.targetType,
    rating: req.body.rating,
    title: req.body.title,
    comment: req.body.comment
  });

  // Calculate local aggregate stats
  const stats = await Review.aggregate([
    { $match: { targetId: req.body.targetId, targetType: req.body.targetType } },
    { $group: { _id: null, avgRating: { $avg: '$rating' }, count: { $sum: 1 } } }
  ]);

  const avg = stats[0]?.avgRating || req.body.rating;

  // Publish domain event
  await EventBus.getInstance().publish('review.created', {
    eventId: randomUUID(),
    eventType: 'review.created',
    timestamp: new Date().toISOString(),
    version: 1,
    data: {
      targetId: review.targetId,
      targetType: review.targetType,
      rating: review.rating,
      aggregateAvg: Number(avg.toFixed(2))
    }
  });

  return res.status(201).json(review);
}
```

---

## 4. Full Compose Stack Update (`infra/docker-compose.yml`)

```yaml
  notification-service:
    build:
      context: ../services/notification-service
      dockerfile: Dockerfile
    environment:
      PORT: 4004
      MONGO_URI: mongodb://mongo:27017/hoppy_notifications
      RABBITMQ_URL: amqp://guest:guest@rabbitmq:5672
    depends_on:
      - mongo
      - rabbitmq
    networks:
      - hoppy-network

  matching-service:
    build:
      context: ../services/matching-service
      dockerfile: Dockerfile
    environment:
      PORT: 4005
      REDIS_URL: redis://redis:6379/0
      RABBITMQ_URL: amqp://guest:guest@rabbitmq:5672
    depends_on:
      - redis
      - rabbitmq
    networks:
      - hoppy-network

  review-service:
    build:
      context: ../services/review-service
      dockerfile: Dockerfile
    environment:
      PORT: 4006
      MONGO_URI: mongodb://mongo:27017/hoppy_reviews
      RABBITMQ_URL: amqp://guest:guest@rabbitmq:5672
    depends_on:
      - mongo
      - rabbitmq
    networks:
      - hoppy-network
```

---

## 5. Verification Checklist

- [ ] New user signs up $\rightarrow$ Notification service generates Welcome notification in MongoDB.
- [ ] User posts a 5-star review $\rightarrow$ Event Service receives `review.created` and updates `Event.averageRating`.
- [ ] Trigger an error in Notification Consumer $\rightarrow$ Verify message enters DLQ after 3 retries in RabbitMQ UI.
- [ ] Call `GET http://localhost:3000/api/recommendations/{userId}/hobbies` $\rightarrow$ Returns ranked recommendations computed with TF-IDF and cached in Redis.
