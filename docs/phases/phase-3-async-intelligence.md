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

```typescript
import { RabbitMQConsumer } from '@hoppy/shared';
import { Notification } from '../models/Notification';

export class NotificationConsumer {
  private consumer: RabbitMQConsumer;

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
        // Idempotent check
        const existing = await Notification.findOne({
          userId: data.organizerId,
          type: 'EVENT_CANCELLED',
          'metadata.eventId': data.eventId,
        });
        if (existing) return;

        await Notification.create({
          userId: data.organizerId,
          type: 'EVENT_CANCELLED',
          title: 'Event Cancelled',
          message: `Your event was marked as cancelled. Reason: ${data.reason || 'None provided'}`,
          metadata: { eventId: data.eventId, reason: data.reason },
        });
      } else if (routingKey === 'user.registered') {
        const existing = await Notification.findOne({
          userId: data.userId,
          type: 'WELCOME',
        });
        if (existing) return;

        await Notification.create({
          userId: data.userId,
          type: 'WELCOME',
          title: 'Welcome to Hoppy! 🐇',
          message: `Explore hobbies matching your interests: ${data.interests?.join(', ')}`,
          metadata: { userId: data.userId },
        });
      }
    });
  }

  async start(rabbitUrl: string) {
    await this.consumer.connect(rabbitUrl);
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
  title: string;
  comment: string;
}

const ReviewSchema = new Schema<IReview>(
  {
    userId: { type: String, required: true },
    targetId: { type: String, required: true },
    targetType: { type: String, enum: ['EVENT', 'HOBBY'], required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    title: { type: String, required: true, trim: true },
    comment: { type: String, required: true }
  },
  { timestamps: true }
);

ReviewSchema.index({ targetId: 1, targetType: 1 });
ReviewSchema.index({ targetId: 1, userId: 1 }, { unique: true }); // 1 review per user/target

export const Review = model<IReview>('Review', ReviewSchema);
```

### Eventual Consistency Sync Workflow
When a review is created in `review-service`:
1. Save `Review` and a `review.created` envelope in the same MongoDB outbox transaction.
2. Publish the pending event with the shared confirmed publisher; use `{ targetId, targetType, rating, aggregateAvg }`.
3. **Event Service Consumer**: Listens to `review.created`, recalculates `averageRating` for `Event` in Postgres using `AVG(rating)`.
4. **Hobby Service Consumer**: Listens to `review.created`, recalculates `popularity = popularity + (rating * 2)`.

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
