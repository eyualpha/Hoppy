# ADR-001: RabbitMQ over Apache Kafka for Asynchronous Event Choreography

## Status
**Accepted**

## Date
2026-11-24

## Context
The Hoppy microservices platform requires an asynchronous messaging backbone for event-driven choreography. Primary asynchronous interactions include:
- `user.registered`: Welcomes the user, projects initial hobby interests into Matching Service.
- `user.updated`: Synchronizes modified profile interests, invalidating cached recommendations in Matching Service.
- `event.cancelled`: Dispatches cancellation notifications with full RSVP attendee recipient lists.
- `review.created`: Updates average ratings and popularity counts asynchronously across Event Service and Hobby Service.

Expected throughput is in the range of $10^3$ to $10^5$ events per day, with peak spikes during popular event registrations. The messaging infrastructure must support:
1. Dynamic routing and wildcard bindings (e.g., `*.cancelled`, `event.*`).
2. Robust Dead Letter Exchange (`hoppy_dlx`) semantics with bounded exponential retries.
3. Minimal operational footprint, cluster management overhead, and resource consumption.

## Decision
We adopt **RabbitMQ (AMQP 0-9-1)** with topic exchanges (`hoppy_exchange`) and dead-letter exchanges (`hoppy_dlx`) over Apache Kafka.

## Consequences

### Positive (Pros)
- **Granular Routing Keys**: Native topic exchange pattern (`fanout`, `direct`, `topic`) allows fine-grained routing key matching without application-level partition filtering.
- **Dead-Letter Exchange (DLX) Semantics**: Built-in dead-letter queues permit failed messages (exceeding retry thresholds) to be automatically routed to `hoppy_dlq` without maintaining custom consumer commit offsets.
- **Operational Simplicity**: RabbitMQ operates as a lightweight, battle-tested broker without the external consensus overhead of Apache ZooKeeper or KRaft metadata management.
- **Polyglot Client Support**: Mature, standard AMQP libraries exist for both Node.js (`amqplib`) and Python (`pika` / `aio-pika`), standardizing connection recovery and prefetch configurations.

### Negative / Trade-offs (Cons)
- **Log Replay Limitations**: RabbitMQ acknowledges and purges messages once consumed, unlike Kafka's immutable append-only commit log which permits replaying arbitrary historical offset ranges.
- **Replay Capability Management**: When historical replay is required (e.g., auditing or cold-start projection rebuilding), Hoppy uses an **Outbox Pattern** with database persistence rather than relying on the message broker as a persistent event store.
