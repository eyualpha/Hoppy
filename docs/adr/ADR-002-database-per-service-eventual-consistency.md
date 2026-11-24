# ADR-002: Database-per-Service & Eventual Consistency Pattern

## Status
**Accepted**

## Date
2026-11-24

## Context
A central architectural requirement of the Hoppy microservices platform (SRS §2.5) is strict data encapsulation: **no service shall directly connect to or query a database owned by another microservice**.

Sharing a single monolithic database or allowing cross-service table joins introduces severe architectural anti-patterns:
- Tight schema coupling, preventing independent schema migrations.
- Accidental cross-domain SQL queries bypassing domain validation and business logic.
- Monolithic failure domains and database lock contention across heterogeneous workloads.

At the same time, microservices must access related data across domain boundaries (e.g., verifying user registration before event creation, displaying average event ratings calculated from reviews, and recommending hobbies matching user interests).

## Decision

We adopt the **Database-per-Service** pattern paired with **Asynchronous Event Choreography** and **Synchronous Resilient RPC** for cross-service interactions:

1. **Polyglot Persistence Allocation**:
   - **User Service**: PostgreSQL (`hoppy_users`). Relational schema enforcing unique email/username constraints and indexing interest arrays.
   - **Event Service**: PostgreSQL (`hoppy_events`). Relational schema with ACID transactional guarantees for RSVP capacity tracking (`maxAttendees` concurrency controls) and PostGIS/Haversine geospatial queries.
   - **Hobby Service**: MongoDB (`hoppy_hobbies`). Flexible document model supporting semi-structured hobby categories, tags, dynamic properties, and search filters.
   - **Review Service**: MongoDB (`hoppy_reviews`). High-throughput document store with compound indexes (`targetId` + `targetType` + `authorId`) for idempotent ratings.
   - **Notification Service**: MongoDB (`hoppy_notifications`). Audit log of sent email dispatch records and templates.
   - **Matching Service**: Redis (`db 0`). Sub-millisecond in-memory vector embeddings, user interest sets, and scored recommendation caches.
   - **API Gateway**: Redis (`db 0`). Distributed sliding-window token rate limiting (`rl:*` namespace) and cached fallback catalogs.

2. **Database Isolation Strategy: Separate Databases/Schemas vs. Isolated Instances**:
   - **Logical Isolation (Staging / Kubernetes Manifest Baseline)**:
     - To optimize compute and operational efficiency in Kubernetes development and staging environments, Hoppy groups stateful workloads by engine type:
       - Single PostgreSQL StatefulSet hosting two completely independent logical databases (`hoppy_users` and `hoppy_events`), initialized via `/docker-entrypoint-initdb.d/init-multiple-databases.sh`.
       - Single MongoDB StatefulSet hosting distinct logical databases (`hoppy_hobbies`, `hoppy_reviews`, `hoppy_notifications`).
     - Distinct credentials or connection URIs ensure that each service container only has access to its designated database. Direct cross-database queries remain strictly forbidden and impossible from application code.
   - **Physical Isolation (High-Scale Production Deployment)**:
     - For production environments with strict blast-radius isolation, compliance requirements, or differing IOPS profiles, the Kubernetes StatefulSets and connection secrets can be swapped for dedicated managed instances (e.g., AWS RDS Aurora PostgreSQL for User and Event services independently, MongoDB Atlas for Hobby and Review services, AWS ElastiCache for Redis).
     - Because connection settings are injected entirely through Kubernetes Secrets (`DATABASE_URL_USER_SERVICE`, `DATABASE_URL_EVENT_SERVICE`, `MONGODB_URI_*`, `REDIS_URL`), transitioning from a shared multi-tenant engine to completely isolated physical database instances requires **zero application code changes**.

3. **Eventual Consistency Mechanism**:
   - Inter-service updates that do not require immediate ACID transactions are coordinated via RabbitMQ domain events:
     - When a review is submitted, Review Service saves the review in MongoDB, writes to its local outbox, and emits `review.created`.
     - Event Service and Hobby Service consume `review.created`, computing and updating `averageRating` and `reviewCount`.
     - Matching Service consumes `user.updated` to evict cached recommendation lists (`rec:hobbies:{userId}`).

4. **Synchronous Cross-Boundary Validation**:
   - When immediate transactional verification is mandatory (such as Event Service validating organizer identity upon event creation), Event Service executes a synchronous HTTP call to User Service wrapped in an `opossum` Circuit Breaker with bounded retries and timeouts (SRS §2.5, §4.4).

## Consequences

### Positive (Pros)
- **Independent Schema Lifecycle**: User and Event teams deploy Prisma migrations (`npx prisma migrate deploy`) without coordinated locks or risking downtime in other services.
- **Optimized Storage Engines**: MongoDB handles dynamic catalog taxonomies; PostgreSQL guarantees strict attendee capacity constraints; Redis guarantees sub-10ms recommendation retrieval.
- **Isolated Failure Domains**: A crash or lock contention in the Review document store does not impact the transactional integrity of User registration or Event ticketing.

### Negative / Trade-offs (Cons)
- **Temporary Inconsistency Window**: Review ratings on Event and Hobby entities reflect changes after a brief lag ($\approx 100\text{--}300\text{ms}$).
- **Distributed Query Complexity**: Aggregated reports (e.g., user profiles with organized events and reviews) require composition at the API Gateway or asynchronous read-model projections rather than simple SQL JOINs.
