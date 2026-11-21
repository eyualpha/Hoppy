# Phase 2 — Core Services (Weeks 3–4)

> **Goal**: Build out domain logic across multiple bounded contexts by implementing the **Hobby Service** (Document Store / MongoDB) and **Event Service** (Relational / PostgreSQL), establish synchronous service-to-service validation, and introduce asynchronous domain event publishing via RabbitMQ.

---

## 📋 Objectives & Learning Milestones

- [ ] **Dual Persistence Strategy (Polyglot Persistence)**: Relational model for transactional events vs. Document model for polymorphic, taggable hobbies.
- [ ] **Service-to-Service Synchronous Auth & Discovery**: Authenticating internal calls using mutual internal API keys and Docker DNS resolution.
- [ ] **Shared Event Contracts**: Strong typing and versioning for events published across boundaries.
- [ ] **Asynchronous Event Publishing**: Outbox/Publisher pattern to broadcast domain events (`event.created`, `user.registered`).
- [ ] **Gateway Expansion**: Routing `/api/hobbies/*` and `/api/events/*` via the custom API Gateway.

---

## 📂 Phase 2 Directory Structure

```
Hoppy/
├── services/
│   ├── api-gateway/              # Updated with hobby & event routes
│   ├── user-service/             # User/profile writes and event outbox
│   ├── hobby-service/            # NEW: TypeScript + MongoDB (Mongoose)
│   │   ├── src/
│   │   │   ├── controllers/      # hobby.controller.ts, category.controller.ts
│   │   │   ├── models/           # Hobby.ts, Category.ts
│   │   │   ├── routes/           # hobby.routes.ts, category.routes.ts
│   │   │   ├── services/         # hobby.service.ts
│   │   │   ├── middleware/       # auth.middleware.ts, errorHandler.ts
│   │   │   ├── seed/             # seed.ts (20+ sample hobbies)
│   │   │   └── index.ts
│   │   ├── tests/
│   │   ├── Dockerfile
│   │   ├── tsconfig.json
│   │   └── package.json
│   └── event-service/            # NEW: TypeScript + PostgreSQL (Prisma)
│       ├── src/
│       │   ├── controllers/      # event.controller.ts, rsvp.controller.ts
│       │   ├── routes/           # event.routes.ts
│       │   ├── services/         # event.service.ts, user-client.service.ts
│       │   ├── events/           # event.publisher.ts
│       │   ├── middleware/       # auth.middleware.ts, validate.ts
│       │   └── index.ts
│       ├── prisma/
│       │   ├── schema.prisma
│       │   └── migrations/
│       ├── tests/
│       ├── Dockerfile
│       ├── tsconfig.json
│       └── package.json
├── shared/src/events/            # Versioned contracts, validation, fixtures, publisher
└── infra/
    └── docker-compose.yml        # Updated with hobby-service & event-service
```

---

## 1. Shared Event Contracts (`shared/events`)

Microservices communicate asynchronously through immutable events. Shared definitions prevent contract drift.

### `shared/events/event-types.ts`
```typescript
export enum DomainEvents {
  USER_REGISTERED = 'user.registered',
  USER_UPDATED = 'user.updated',
  EVENT_CREATED = 'event.created',
  EVENT_UPDATED = 'event.updated',
  EVENT_CANCELLED = 'event.cancelled',
  EVENT_RSVP_ADDED = 'event.rsvp.added'
}

export interface BaseEvent<T> {
  eventId: string;
  eventType: DomainEvents;
  timestamp: string;
  version: number;
  data: T;
}
```

### `shared/events/user-events.ts`
```typescript
import { BaseEvent, DomainEvents } from './event-types';

export interface UserRegisteredPayload {
  userId: string;
  email: string;
  username: string;
  interests: string[];
}

export type UserRegisteredEvent = BaseEvent<UserRegisteredPayload>;
```

### `shared/events/event-domain-events.ts`
```typescript
import { BaseEvent, DomainEvents } from './event-types';

export interface EventCreatedPayload {
  id: string;
  title: string;
  description: string;
  hobbyId: string;
  organizerId: string;
  location: {
    city: string;
    address: string;
    lat: number;
    lng: number;
  };
  startDate: string;
  maxAttendees: number;
}

export type EventCreatedEvent = BaseEvent<EventCreatedPayload>;

export interface EventCancelledPayload {
  eventId: string;
  organizerId: string;
  reason?: string;
}

export type EventCancelledEvent = BaseEvent<EventCancelledPayload>;
```

### `shared/events/rabbitmq-bus.ts`

> This initial sketch is superseded by `RabbitMQEventPublisher` in
> `shared/src/events/rabbitmq-publisher.ts`, which uses a confirm channel and
> reconnects. Producers must persist events to their local outbox before publishing.

```typescript
import amqp, { Channel, Connection } from 'amqplib';

export class EventBus {
  private static instance: EventBus;
  private connection: Connection | null = null;
  private channel: Channel | null = null;
  private readonly exchange = 'hoppy_topic_exchange';

  private constructor() {}

  public static getInstance(): EventBus {
    if (!EventBus.instance) {
      EventBus.instance = new EventBus();
    }
    return EventBus.instance;
  }

  public async connect(url: string): Promise<void> {
    try {
      this.connection = await amqp.connect(url);
      this.channel = await this.connection.createChannel();
      await this.channel.assertExchange(this.exchange, 'topic', { durable: true });
      console.log(`[EventBus] Connected and exchange '${this.exchange}' asserted.`);
    } catch (error) {
      console.error('[EventBus] Connection failed', error);
      throw error;
    }
  }

  public async publish<T>(routingKey: string, message: T): Promise<boolean> {
    if (!this.channel) {
      throw new Error('[EventBus] Channel not initialized. Call connect() first.');
    }
    const payload = Buffer.from(JSON.stringify(message));
    return this.channel.publish(this.exchange, routingKey, payload, {
      persistent: true,
      contentType: 'application/json',
      timestamp: Date.now()
    });
  }

  public async close(): Promise<void> {
    await this.channel?.close();
    await this.connection?.close();
  }
}
```

---

## Delivery Guarantees and Contract Evolution

The canonical topic exchange is `hoppy_topic_exchange`; the Phase 1 `user-events`
name is retired so all producers and consumers use the SRS topology. Shared event
contracts currently use envelope version `1`, a generated UUID `eventId`, an ISO-8601
`timestamp`, a typed `data` payload, and the event name as the routing key. The shared
fixtures are JSON-round-tripped and parsed by the same runtime validator consumers
should use.

The User Service uses a **transactional outbox**, not direct post-commit publishing:
each registration/profile update writes its domain row and complete event envelope
in one PostgreSQL transaction. A background dispatcher publishes persistent JSON
messages using RabbitMQ publisher confirmations and marks an outbox record sent only
after confirmation. If the broker is unavailable, the database write remains
successful and the event stays pending for retry. A crash after broker confirmation
but before marking the row can redeliver the event; delivery is therefore at-least-once,
and consumers must deduplicate by `eventId`. This guarantee is scoped to the User
Service database and broker connection; Event and Review producers should adopt an
outbox in their own persistence stores when those write capabilities are implemented.

Additive optional payload fields may be introduced compatibly; removing or changing
field meaning requires a SemVer-major shared-contract release. An incompatible event
payload requires a new event version, with old and new versions supported during
consumer rollout. `review.created` uses `rating` (not `newRating`) alongside
`aggregateAvg`, matching the SRS dictionary. `user.updated` carries the same identity
and interests fields as registration so Matching can invalidate its user cache.

The snippets above describe the intended contracts/topology; this section and the
shared package are authoritative for delivery guarantees and runtime behavior.

## 2. Hobby Service (MongoDB + Mongoose)

### Catalog Mutation Authorization and API Contracts

The current identity/JWT model has no administrator role or catalog ownership
permissions. Therefore, catalog mutations are **not** authorized merely because a
caller has a user access token: `POST`, `PATCH`, and `DELETE` operations on hobbies
and categories require the service-to-service `x-internal-service-key` credential,
configured as `INTERNAL_SERVICE_KEY`. Missing credentials return `401`; invalid
credentials return `403`. Reads remain public. The secret must be injected through
deployment configuration, never sent to browsers or exposed by the API Gateway.
Do not add user/admin mutation access until a trusted role/authorization model is
defined. This is a service credential boundary, not per-caller authorization; any
future management UI must use a trusted backend.

The category REST contract is:

| Method and path | Access | Contract |
|---|---|---|
| `GET /api/categories` | Public | Return categories ordered by name; optional `parentId` filters direct children, and `parentId=root` selects roots. |
| `GET /api/categories/:id` | Public | Return one category with its direct children; unknown/malformed IDs return `404`/`400`. |
| `POST /api/categories` | Internal key | `{ name, slug?, description?, icon?, parentCategory? }`; omitted slug is generated from name; parent is an existing category ID or `null`. |
| `PATCH /api/categories/:id` | Internal key | Partial category fields; reject self-parenting and descendant cycles. |
| `DELETE /api/categories/:id` | Internal key | Hard-delete only when no child categories or hobbies reference it; otherwise return `409`. |

Hobby reads use `GET /api/hobbies`, `GET /api/hobbies/:id`; mutations use
`POST /api/hobbies`, `PATCH /api/hobbies/:id`, and `DELETE /api/hobbies/:id` with
the same internal-key requirement. Creation accepts the documented hobby fields
(`name`, `description`, `category`, `tags`, `difficulty`, `imageUrl`, `popularity`,
and optional `slug`, generated from `name` when omitted); updates are partial.
Deletion sets `isDeleted` and preserves the
record. Normal list/detail/update operations exclude deleted records. Names and
slugs are unique case-insensitively across active and deleted records to preserve
historical identity and prevent a recreated slug from pointing at a different
hobby. Category/hobby validation errors use
`{ success: false, message, code, details? }`; not-found, conflict, and invalid
input map to HTTP `404`, `409`, and `400`, respectively.
If `INTERNAL_SERVICE_KEY` is unset, mutation requests return HTTP `503`
(`MUTATIONS_UNAVAILABLE`) rather than silently accepting writes.
Successful operations use `{ success: true, data }`; hobby lists also include
pagination metadata.

`GET /api/hobbies` accepts optional `search`, `category`, `difficulty`, and
`tag` filters together with `page` (default `1`) and `limit` (default `10`,
maximum `50`). Search uses MongoDB's text index across hobby names,
descriptions, and tags, ordering matches by text score; unsearched listings
order by popularity descending. Every list query excludes soft-deleted hobbies,
and results populate category name, slug, icon, and parent-category details.

The category API and authorization rules above were established before implementing
the handlers. The snippets below are illustrative and do not override the specified
service-key restriction or validation behavior.

### `services/hobby-service/src/models/Category.ts`
```typescript
import { Schema, model, Document, Types } from 'mongoose';

export interface ICategory extends Document {
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  parentCategory?: Types.ObjectId;
}

const CategorySchema = new Schema<ICategory>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    slug: { type: String, required: true, lowercase: true, unique: true },
    description: { type: String },
    icon: { type: String, default: 'sparkles' },
    parentCategory: { type: Schema.Types.ObjectId, ref: 'Category', default: null }
  },
  { timestamps: true }
);

export const Category = model<ICategory>('Category', CategorySchema);
```

### `services/hobby-service/src/models/Hobby.ts`
```typescript
import { Schema, model, Document, Types } from 'mongoose';

export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';

export interface IHobby extends Document {
  name: string;
  slug: string;
  description: string;
  category: Types.ObjectId;
  tags: string[];
  difficulty: DifficultyLevel;
  imageUrl?: string;
  popularity: number;
  isDeleted: boolean;
}

const HobbySchema = new Schema<IHobby>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    slug: { type: String, required: true, lowercase: true, unique: true },
    description: { type: String, required: true },
    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
    tags: [{ type: String, lowercase: true, trim: true }],
    difficulty: {
      type: String,
      enum: ['beginner', 'intermediate', 'advanced'],
      default: 'beginner'
    },
    imageUrl: { type: String },
    popularity: { type: Number, default: 0 },
    isDeleted: { type: Boolean, default: false }
  },
  { timestamps: true }
);

// Indexes for fast searching and tag queries
HobbySchema.index({ name: 'text', description: 'text', tags: 'text' });
HobbySchema.index({ category: 1, popularity: -1 });

export const Hobby = model<IHobby>('Hobby', HobbySchema);
```

### `services/hobby-service/src/services/hobby.service.ts`
```typescript
import { Hobby, IHobby } from '../models/Hobby';

export interface QueryFilters {
  category?: string;
  difficulty?: string;
  tag?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export class HobbyService {
  async getHobbies(filters: QueryFilters) {
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(filters.limit) || 10));
    const skip = (page - 1) * limit;

    const query: any = { isDeleted: false };

    if (filters.category) query.category = filters.category;
    if (filters.difficulty) query.difficulty = filters.difficulty;
    if (filters.tag) query.tags = filters.tag.toLowerCase();
    if (filters.search) {
      query.$text = { $search: filters.search };
    }

    const [items, total] = await Promise.all([
      Hobby.find(query)
        .populate('category', 'name slug icon')
        .sort(filters.search ? { score: { $meta: 'textScore' } } : { popularity: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Hobby.countDocuments(query)
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  async getHobbyById(id: string) {
    const item = await Hobby.findOne({ _id: id, isDeleted: false }).populate('category');
    if (!item) throw new Error('Hobby not found');
    return item;
  }

  async createHobby(data: Partial<IHobby>) {
    return Hobby.create(data);
  }

  async softDeleteHobby(id: string) {
    return Hobby.findByIdAndUpdate(id, { isDeleted: true }, { new: true });
  }
}
```

### `services/hobby-service/src/seed/seed.ts`

The committed seed catalog provides 24 hobby records across eight categories,
including two child categories. It upserts by stable slug with `$setOnInsert`, so
reruns do not duplicate records or overwrite edits made after the initial seed. Run with
`npm run seed --workspace=services/hobby-service`.

```typescript
import mongoose from 'mongoose';
import { Category } from '../models/Category';
import { Hobby } from '../models/Hobby';

const sampleData = [
  {
    category: { name: 'Outdoors & Adventure', slug: 'outdoors', icon: 'mountain' },
    hobbies: [
      { name: 'Bouldering', description: 'Indoor and outdoor rock climbing on short walls without ropes.', tags: ['climbing', 'fitness', 'grip'], difficulty: 'intermediate' },
      { name: 'Birdwatching', description: 'Observing birds in their natural habitats with binoculars and notebooks.', tags: ['nature', 'wildlife', 'mindfulness'], difficulty: 'beginner' },
      { name: 'Trail Running', description: 'Running on off-road paths, mountain terrains, and forests.', tags: ['running', 'cardio', 'nature'], difficulty: 'intermediate' },
      { name: 'Urban Kayaking', description: 'Paddling along waterways and canals through city routes.', tags: ['water', 'kayak', 'paddle'], difficulty: 'beginner' }
    ]
  },
  {
    category: { name: 'Creative Arts', slug: 'arts', icon: 'palette' },
    hobbies: [
      { name: 'Pottery & Ceramics', description: 'Hand-building and wheel-throwing clay artifacts and mugs.', tags: ['clay', 'craft', 'art'], difficulty: 'intermediate' },
      { name: 'Film Photography', description: 'Shooting 35mm and medium format analog film.', tags: ['cameras', 'darkroom', 'visuals'], difficulty: 'intermediate' },
      { name: 'Digital Illustration', description: 'Drawing and painting characters and environments in Procreate/Photoshop.', tags: ['drawing', 'digital', 'design'], difficulty: 'beginner' }
    ]
  },
  {
    category: { name: 'Technology & Tinkering', slug: 'tech', icon: 'cpu' },
    hobbies: [
      { name: 'FPV Drone Flying', description: 'First-person view acrobatic and cinematic drone piloting.', tags: ['drones', 'electronics', 'aviation'], difficulty: 'advanced' },
      { name: 'Home Bartending & Mixology', description: 'Crafting signature cocktails, syrups, and infusions.', tags: ['cocktails', 'drinks', 'flavors'], difficulty: 'beginner' }
    ]
  }
];

export async function runSeed(mongoUri: string) {
  await mongoose.connect(mongoUri);
  console.log('[Seed] Connected to MongoDB');

  for (const block of sampleData) {
    const categoryDoc = await Category.findOneAndUpdate(
      { slug: block.category.slug },
      block.category,
      { upsert: true, new: true }
    );

    for (const h of block.hobbies) {
      const slug = h.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      await Hobby.findOneAndUpdate(
        { slug },
        { ...h, slug, category: categoryDoc._id, popularity: Math.floor(Math.random() * 100) },
        { upsert: true }
      );
    }
  }

  console.log('[Seed] Seed completed successfully.');
  await mongoose.disconnect();
}
```

---

## 3. Event Service (PostgreSQL + Prisma)

The Event Service owns event and RSVP tables in PostgreSQL and never reads from the
User Service database. Event creation uses the authenticated JWT identity (gateway
`x-user-id` in a proxied request) as `organizerId` and validates that identity with
`GET /internal/users/:id/validate`.

Protected internal calls require `x-internal-service-key`. Missing keys return `401`,
incorrect keys return `403`, and an unconfigured key returns `503`. A `404` response
is an absent user; timeout or connection failures return a separate unavailable
result to callers. The Phase 4 resilience wrapper is responsible for retries and a
circuit breaker.

Event lifecycle endpoints:

- `POST /api/events` creates a `PUBLISHED` event and writes `event.created` to the local outbox.
- `GET /api/events` lists events; `GET /api/events/:id` reads one event.
- `PATCH /api/events/:id` updates an event; only the organizer may update it.
- `POST /api/events/:id/cancel` or `DELETE /api/events/:id` cancels an event; only the organizer may cancel it.

Create payload fields are `title`, `description`, `hobbyId`, `city`, `address`,
`latitude`, `longitude`, `startDate`, optional `endDate`, and `maxAttendees`.
Location may also be supplied as a nested `{ city, address, lat, lng }` object.

### `services/event-service/prisma/schema.prisma`
```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

enum EventStatus {
  DRAFT
  PUBLISHED
  CANCELLED
  COMPLETED
}

enum RsvpStatus {
  GOING
  MAYBE
  NOT_GOING
}

model Event {
  id               String       @id @default(uuid())
  title            String
  description      String
  hobbyId          String       // Logical reference to MongoDB Hobby ID
  organizerId      String       // Logical reference to PostgreSQL User ID
  city             String
  address          String
  latitude         Float
  longitude        Float
  startDate        DateTime
  endDate          DateTime?
  maxAttendees     Int          @default(20)
  currentAttendees Int          @default(0)
  status           EventStatus  @default(PUBLISHED)
  averageRating    Float?       @default(0.0)
  imageUrl         String?
  createdAt        DateTime     @default(now())
  updatedAt        DateTime     @updatedAt

  rsvps            Rsvp[]

  @@index([hobbyId])
  @@index([city, startDate])
  @@index([organizerId])
}

model Rsvp {
  id        String     @id @default(uuid())
  eventId   String
  userId    String     // Logical reference to User
  status    RsvpStatus @default(GOING)
  createdAt DateTime   @default(now())

  event     Event      @relation(fields: [eventId], references: [id], onDelete: Cascade)

  @@unique([eventId, userId])
  @@index([userId])
}
```

### Inter-Service Communication (`user-client.service.ts`)
The Event Service verifies that the `organizerId` exists in User Service before creating an event:

```typescript
import axios, { AxiosInstance } from 'axios';

export class UserClientService {
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      baseURL: process.env.USER_SERVICE_INTERNAL_URL || 'http://user-service:4001',
      timeout: 3000,
      headers: {
        'x-internal-api-key': process.env.INTERNAL_SERVICE_KEY || 'internal_super_secret'
      }
    });
  }

  async validateUserExists(userId: string): Promise<boolean> {
    try {
      const response = await this.client.get(`/internal/users/${userId}/validate`);
      return response.status === 200 && response.data.valid === true;
    } catch (err: any) {
      if (err.response && err.response.status === 404) {
        return false;
      }
      console.error('[UserClientService] Error verifying user:', err.message);
      throw new Error('User verification service unavailable');
    }
  }
}
```

### Event Publisher (`services/event-service/src/events/event.publisher.ts`)
```typescript
import { EventBus } from '../../../shared/events/rabbitmq-bus';
import { DomainEvents } from '../../../shared/events/event-types';
import { EventCreatedEvent, EventCancelledEvent } from '../../../shared/events/event-domain-events';
import { randomUUID } from 'crypto';

export class EventDomainPublisher {
  static async publishCreated(eventData: any) {
    const payload: EventCreatedEvent = {
      eventId: randomUUID(),
      eventType: DomainEvents.EVENT_CREATED,
      timestamp: new Date().toISOString(),
      version: 1,
      data: {
        id: eventData.id,
        title: eventData.title,
        description: eventData.description,
        hobbyId: eventData.hobbyId,
        organizerId: eventData.organizerId,
        location: {
          city: eventData.city,
          address: eventData.address,
          lat: eventData.latitude,
          lng: eventData.longitude
        },
        startDate: eventData.startDate.toISOString(),
        maxAttendees: eventData.maxAttendees
      }
    };

    await EventBus.getInstance().publish(DomainEvents.EVENT_CREATED, payload);
  }

  static async publishCancelled(eventId: string, organizerId: string, reason?: string) {
    const payload: EventCancelledEvent = {
      eventId: randomUUID(),
      eventType: DomainEvents.EVENT_CANCELLED,
      timestamp: new Date().toISOString(),
      version: 1,
      data: { eventId, organizerId, reason }
    };

    await EventBus.getInstance().publish(DomainEvents.EVENT_CANCELLED, payload);
  }
}
```

### Geospatial Nearby Query (`services/event-service/src/services/event.service.ts`)
Using Haversine formula directly in PostgreSQL via Prisma raw query:

```typescript
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export async function findNearbyEvents(lat: number, lng: number, radiusKm: number = 25) {
  // 6371 is Earth's mean radius in kilometers
  return prisma.$queryRaw`
    SELECT id, title, description, city, address, latitude, longitude, "startDate", "currentAttendees", "maxAttendees",
      (6371 * acos(
        cos(radians(${lat})) * cos(radians(latitude)) *
        cos(radians(longitude) - radians(${lng})) +
        sin(radians(${lat})) * sin(radians(latitude))
      )) AS distance_km
    FROM "Event"
    WHERE status = 'PUBLISHED'
    GROUP BY id
    HAVING (6371 * acos(
        cos(radians(${lat})) * cos(radians(latitude)) *
        cos(radians(longitude) - radians(${lng})) +
        sin(radians(${lat})) * sin(radians(latitude))
      )) <= ${radiusKm}
    ORDER BY distance_km ASC
    LIMIT 50;
  `;
}
```

---

## 4. Gateway Integration

Add proxy routes in `services/api-gateway/src/index.ts`:

```typescript
// Route to Hobby Service
app.use(
  '/api/hobbies',
  createProxyMiddleware({
    target: process.env.HOBBY_SERVICE_URL || 'http://hobby-service:4002',
    changeOrigin: true
  })
);

// Route to Event Service
app.use(
  '/api/events',
  createProxyMiddleware({
    target: process.env.EVENT_SERVICE_URL || 'http://event-service:4003',
    changeOrigin: true
  })
);
```

---

## 5. Docker Compose Update (`infra/docker-compose.yml`)

Add the two services:

```yaml
  hobby-service:
    build:
      context: ../services/hobby-service
      dockerfile: Dockerfile
    environment:
      PORT: 4002
      MONGO_URI: mongodb://mongo:27017/hoppy_hobbies
      RABBITMQ_URL: amqp://guest:guest@rabbitmq:5672
    depends_on:
      - mongo
      - rabbitmq
    networks:
      - hoppy-network

  event-service:
    build:
      context: ../services/event-service
      dockerfile: Dockerfile
    environment:
      PORT: 4003
      DATABASE_URL: postgresql://hoppy:secretpassword@postgres:5432/hoppy_events?schema=public
      USER_SERVICE_INTERNAL_URL: http://user-service:4001
      INTERNAL_SERVICE_KEY: internal_super_secret
      RABBITMQ_URL: amqp://guest:guest@rabbitmq:5672
    depends_on:
      - postgres
      - rabbitmq
      - user-service
    networks:
      - hoppy-network
```

---

## 6. Verification & Step-by-Step Testing

1. **Start infrastructure & services**:
   ```bash
   docker compose up --build -d hobby-service event-service api-gateway
   ```
2. **Seed Hobbies**:
   ```bash
   docker compose exec hobby-service npm run seed
   ```
3. **Verify Gateway Routing**:
   ```bash
   curl http://localhost:3000/api/hobbies
   ```
4. **Create Event via Gateway with JWT**:
   ```bash
   curl -X POST http://localhost:3000/api/events \
     -H "Authorization: Bearer <VALID_JWT>" \
     -H "Content-Type: application/json" \
     -d '{
       "title": "Sunset Bouldering at Castle Rock",
       "description": "Casual outdoor bouldering session for all grades.",
       "hobbyId": "<VALID_HOBBY_MONGO_ID>",
       "city": "San Francisco",
       "address": "Castle Rock State Park",
       "latitude": 37.2309,
       "longitude": -122.0965,
       "startDate": "2026-11-05T17:00:00Z",
       "maxAttendees": 12
     }'
   ```
5. **Check RabbitMQ Management (`http://localhost:15672`)**:
   Verify exchange `hoppy_topic_exchange` received message with key `event.created`.
