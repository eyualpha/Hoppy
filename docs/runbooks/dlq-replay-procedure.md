# Runbook: RabbitMQ Consumer Retries, Dead-Letter Queues, and Replay Procedure

This document specifies the fault-tolerant message consumption architecture for the Hoppy platform, reconciles broker vs. application retry headers (`x-death` vs. `x-retry-count`), resolves competing Dead Letter Queue (DLQ) naming conventions, and provides standard operating procedures for poison pill inspection and dead-letter replay.

---

## 1. Architectural Topology & Isolated Retry Pattern

### 1.1 The Rebroadcasting Anti-Pattern
In a topic exchange topology (`hoppy_topic_exchange`), multiple consumer queues bind to shared routing patterns (e.g., both `notification_events_q` and `matching_events_q` bind to `user.registered`).

If a consumer attempts to retry a failed message by re-publishing to `hoppy_topic_exchange` with the original routing key:
- **Flaw**: Every unrelated subscriber bound to that routing key receives duplicate messages each time the first consumer retries.
- **Impact**: Cascade duplication (e.g., re-running expensive machine learning similarity computations on the Python Matching Service whenever email delivery fails in the Notification Service).

### 1.2 The Solution: Dedicated Isolated Retry Exchange & Queue
To guarantee that retries **never rebroadcast to unrelated subscribers**, each consumer queue owns an isolated retry topology:

```
[hoppy_topic_exchange] ──(event.*, user.registered)──> [notification_events_q] ──(Handler)
                                                                 │
                                                   (Failure: retryCount < 3)
                                                                 ▼
[notification_events_q.retry] (TTL backoff) <──(Direct)── [notification_events_q.retry (Exchange)]
           │
  (TTL expires: auto dead-letter back to main queue)
           ▼
[notification_events_q] ──(Retry Attempt 1..3)
           │
   (Failure: retryCount >= 3)
           ▼
      [hoppy_dlx] (Fanout Dead-Letter Exchange)
      ┌────┴──────────────────────────┐
      ▼                               ▼
[dead_letter_q]               [notification_dlq]
(Central Ops Inspection)      (Service-Specific Triage)
```

1. **Main Consumer Queue (`notification_events_q`)**:
   - Durable: `true`
   - Dead-letter exchange argument: `x-dead-letter-exchange: hoppy_dlx`
   - Priority argument: `x-max-priority: 10`
   - Bound to `hoppy_topic_exchange` on desired domain events (`event.*`, `user.registered`).

2. **Isolated Retry Direct Exchange & Queue (`notification_events_q.retry`)**:
   - Direct exchange: `notification_events_q.retry`
   - Queue: `notification_events_q.retry`
   - Queue arguments:
     - `x-dead-letter-exchange: ""` (RabbitMQ default direct exchange)
     - `x-dead-letter-routing-key: notification_events_q`
   - Bound to `notification_events_q.retry` exchange on routing key `notification_events_q`.
   - **Mechanism**: When a handler fails with `retryCount < 3`, the message is published to `notification_events_q.retry` exchange with an `expiration` header set to the exponential backoff delay (e.g. 1000ms, 2000ms, 4000ms). When the TTL expires, RabbitMQ routes it directly and exclusively back into `notification_events_q`.

3. **Dead-Letter Fanout Exchange (`hoppy_dlx`)**:
   - Fanout exchange: `hoppy_dlx` (durable).
   - Any message reaching max retries is published to `hoppy_dlx`.

---

## 2. Reconciling `x-death` vs. `x-retry-count`

There are two distinct header tracking mechanisms in RabbitMQ distributed architectures:

| Header | Origin / Owner | Type | Purpose |
|---|---|---|---|
| **`x-death`** | RabbitMQ Broker | Array of Tables | Automatically prepended by RabbitMQ whenever a message is dropped due to queue TTL, queue length limits, or negative acknowledgement (`nack`/`reject` with `requeue=false`). Contains `{ queue, reason, count, exchange, routing-keys, time }`. |
| **`x-retry-count`** | Application Layer (`@hoppy/shared`) | Integer (`0, 1, 2, 3`) | Explicit deterministic attempt counter managed by `RabbitMQConsumer`. Increments on each transient handler failure and bounds retries to a hard cap of 3. |

### Reconciliation Policy
1. **Application Logic uses `x-retry-count`**: The consumer inspects `headers['x-retry-count'] || 0`. If `retryCount < maxRetries` (default 3), the application schedules an isolated retry and increments `x-retry-count`. If `retryCount >= maxRetries`, it routes to `hoppy_dlx`.
2. **Broker History uses `x-death`**: When inspecting dead-lettered messages in the DLQ, operators review both `x-retry-count` (application attempts) and the `x-death` array (which documents broker-level queue transfers, timestamps, and reasons).
3. **Audit Trail Preservation**: When dead-lettering, `RabbitMQConsumer` adds:
   - `x-retry-count`: Final retry attempt count (e.g. `3`).
   - `x-death-reason`: `max-retries-exceeded`.
   - `x-original-routing-key`: Original domain routing key (`event.cancelled`, `user.registered`).
   - `x-original-exchange`: `hoppy_topic_exchange`.
   - `x-error-message`: Sanitized error message from the thrown exception.
   - `x-error-stack`: Full stack trace for forensic analysis.
   - `x-failed-at`: ISO-8601 timestamp of failure.

---

## 3. Reconciling Competing DLQ Names: `dead_letter_q` vs. `notification_dlq`

In early architectural sketches, two different DLQ names appeared:
- `docs/phases/phase-3-async-intelligence.md` topology diagram referenced a platform-wide `dead_letter_q`.
- `phase-3-async-intelligence.md` consumer code referenced a service-scoped `notification_dlq`.

### Reconciliation Strategy: Dual-Binding Topology
`hoppy_dlx` is configured as a **fanout exchange**. In `shared/src/events/rabbitmq-consumer.ts`, the consumer asserts and binds **both queues**:
1. **`dead_letter_q` (Platform-Wide Inspection)**: Bound to `hoppy_dlx`. Monitored by cross-functional Platform Ops, automated health checks, and alerting systems.
2. **`notification_dlq` (Service-Specific Triage)**: Bound to `hoppy_dlx`. Allows the Notification Service engineering team to isolate, debug, and replay notification-specific failures without cross-service noise.

Both queues receive identical dead-letter copies with full fidelity and headers.

---

## 4. Poison Message Inspection Guide

### 4.1 Via RabbitMQ Management Web UI
1. Navigate to `http://localhost:15672` (credentials from environment: `hoppy_rabbit` / `hoppy_rabbit_secret`).
2. Go to the **Queues** tab and click `dead_letter_q` or `notification_dlq`.
3. Scroll to **Get messages**:
   - Set **Ack Mode**: `Nack message requeue true` (do NOT consume destructively while inspecting).
   - Click **Get Message(s)**.
4. Inspect the **Headers** payload:
   - `x-retry-count`: Confirms message failed 3 attempts.
   - `x-error-message`: Shows the root exception (e.g., `Template rendering failed`, `SMTP 535 Authentication failure`).
   - `x-original-routing-key`: Indicates event type (`event.cancelled`).
   - `x-failed-at`: Exact timestamp.

### 4.2 Via RabbitMQ CLI (`rabbitmqadmin`)
```bash
docker compose exec rabbitmq rabbitmqadmin get queue=dead_letter_q count=5 requeue=true
```

---

## 5. Step-by-Step Replay Procedure

Once the underlying issue is resolved (e.g. database schema migrated, SMTP credentials refreshed, or third-party service recovered), dead-lettered messages can be safely replayed.

### 5.1 Programmatic / API Replay (Recommended)
The Notification Service exposes an internal ops endpoint:

```bash
curl -X POST http://localhost:4004/internal/replay-dlq \
  -H "Content-Type: application/json" \
  -d '{
    "fromQueue": "dead_letter_q",
    "targetQueue": "notification_events_q",
    "maxMessages": 100
  }'
```

**Expected Response**:
```json
{
  "success": true,
  "message": "Replayed 12 messages from dead_letter_q to notification_events_q",
  "data": {
    "replayedCount": 12,
    "errors": []
  }
}
```

### 5.2 What the Replay Engine Does
1. Pulls message with acknowledgement control from `fromQueue`.
2. Clears transient error headers (`x-death-reason`, `x-error-message`, `x-error-stack`, `x-last-error`).
3. Resets `x-retry-count: 0`.
4. Appends audit headers:
   - `x-replayed-at`: ISO-8601 timestamp.
   - `x-replayed-from`: Origin queue (`dead_letter_q`).
5. Publishes message directly to `targetQueue` (`notification_events_q`) via default direct exchange `""`.
6. Acknowledges message in DLQ only after successful publish, ensuring zero message loss.

### 5.3 Manual Replay via RabbitMQ Shovel Plugin
Alternatively, using RabbitMQ's built-in Shovel dynamic shovel:
```bash
docker compose exec rabbitmq rabbitmqctl set_parameter shovel replay-notifications \
  '{"src-uri": "amqp://", "src-queue": "notification_dlq", "dest-uri": "amqp://", "dest-queue": "notification_events_q"}'
```
After completion, delete the shovel:
```bash
docker compose exec rabbitmq rabbitmqctl clear_parameter shovel replay-notifications
```

---

## 6. Idempotency Guarantees (No Duplicate Side Effects)

To ensure that redeliveries or replayed messages do not produce duplicate notifications or side effects:
- **`event.cancelled`**: The consumer checks MongoDB for an existing document matching `{ userId: organizerId, type: 'EVENT_CANCELLED', 'metadata.eventId': eventId }`. If found, processing completes immediately without creating duplicate records.
- **`user.registered`**: The consumer checks `{ userId, type: 'WELCOME' }` before inserting or sending welcome emails.
- Redeliveries are completely idempotent and safe.
