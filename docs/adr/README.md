# 📜 Architecture Decision Records (ADRs)

This directory documents the significant architectural decisions made during the design, implementation, and production hardening of the **Hoppy** microservices platform. Every ADR follows the standard **Context — Decision — Consequences (Pros/Cons)** structure and references the formal System Requirements Specification (SRS).

---

## 📑 ADR Index

| ADR | Title | Status | Core Topic | Reference / Ticket |
| :--- | :--- | :--- | :--- | :--- |
| [**ADR-001**](file:///home/eyu/Hoppy/docs/adr/ADR-001-rabbitmq-over-kafka.md) | RabbitMQ over Apache Kafka for Asynchronous Event Choreography | **Accepted** | Event broker selection, topic exchanges, DLQ semantics, outbox pattern | SRS §2.5, §3.3, §6.4 (HOPPY-12, HOPPY-18) |
| [**ADR-002**](file:///home/eyu/Hoppy/docs/adr/ADR-002-database-per-service-eventual-consistency.md) | Database-per-Service & Eventual Consistency Pattern | **Accepted** | Polyglot persistence, schema isolation, eventual consistency window | SRS §2.5, §3.2, §4.4, §4.7 (HOPPY-7, HOPPY-22) |
| [**ADR-003**](file:///home/eyu/Hoppy/docs/adr/ADR-003-custom-express-gateway-vs-kong.md) | Custom Express.js API Gateway vs. Off-the-Shelf Kong/Envoy | **Accepted** | Edge routing, JWT validation, distributed rate limiting, graceful fallback | SRS §3.1, §4.1, NFR-PERF-001 (HOPPY-10, HOPPY-26) |
| [**ADR-004**](file:///home/eyu/Hoppy/docs/adr/ADR-004-kubernetes-storage-and-secret-management.md) | Kubernetes Storage Architecture, Secret Injection & Migrations | **Accepted** | StatefulSets, RWO volume management, secret templates, pre-deploy migrations | SRS §2.5, NFR-SEC-002 (HOPPY-31) |
| [**ADR-005**](file:///home/eyu/Hoppy/docs/adr/ADR-005-kubernetes-workloads-ingress-and-autoscaling.md) | Kubernetes Workload Architecture, Ingress Routing & Autoscaling | **Accepted** | Rolling updates (`maxUnavailable: 0`), NGINX Ingress, HPA policies, connection pools | SRS §2.4, §2.5, NFR-PERF-003 (HOPPY-32) |
| [**ADR-006**](file:///home/eyu/Hoppy/docs/adr/ADR-006-immutable-releases-vulnerability-scanning-and-rollback.md) | Immutable Container Release Tagging, Vulnerability Gating & Rollback | **Accepted** | Git commit-SHA tagging, Trivy vulnerability gates, automated rollback | SRS NFR-SEC-002, NFR-MAINT-001 (HOPPY-33) |

---

## 🎯 Architecture Principles Summary

1. **Autonomous Service Boundaries**: Microservices own their domain data models and persistence stores. Direct queries across database boundaries are strictly prohibited.
2. **Explicit Trade-Offs**: Eventual consistency is accepted for statistical rating updates and recommendation projections in exchange for horizontal scalability and independent schema deployments.
3. **Defense in Depth**: Edge rate limiting, non-root container runtimes (`USER hoppy` / `USER appuser`), automated vulnerability gating, and Expand-Contract database migrations.
4. **Observable & Resilient**: Every synchronous internal call is protected by circuit breakers and retries; all asynchronous messages feature bounded retries and DLQs; distributed traces propagate via W3C `traceparent`.
