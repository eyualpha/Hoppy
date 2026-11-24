# ADR-003: Custom Express.js API Gateway vs. Off-the-Shelf Kong/Envoy

## Status
**Accepted**

## Date
2026-11-24

## Context
The Hoppy platform requires a centralized edge ingress layer responsible for:
- Reverse proxy routing to internal microservices (Ports 4001–4006).
- JWT validation, standard header injection (`x-request-id`, `x-user-id`, `traceparent`).
- Distributed Redis rate limiting with distinct tiers for public vs. authenticated endpoints.
- Circuit-breaking, metrics exposition (`/metrics`), health checking (`/health`, `/health/ready`), and graceful recommendation fallback (serving curated hobby fallbacks when Matching Service is offline).

We evaluated two architectural approaches:
1. Adopting an off-the-shelf API Gateway (such as Kong, Traefik, or Envoy).
2. Building a custom lightweight TypeScript/Express.js API Gateway using `http-proxy-middleware`.

## Decision
We build a dedicated **custom Express.js API Gateway** for edge application logic, while deploying a standard **NGINX Ingress Controller** in Kubernetes for TLS termination and cluster edge routing.

## Consequences

### Positive (Pros)
- **Shared Codebase & Type Safety**: The gateway leverages the shared TypeScript library (`@hoppy/shared`), reusing standard logger, metrics registry, circuit breaker, and tracing instrumentation.
- **Custom Application Fallback Logic**: Complex degradation rules (e.g., graceful fallback to cached catalog hobbies when Matching Service fails readiness checks) are implemented cleanly in application code without custom Lua or WASM plugins.
- **Header Propagation Control**: Complete control over distributed tracing context injection and standardized JSON log formatting.
- **Zero Third-Party Configuration Latency**: Routes and rate limits are defined directly in code and unit/integration tested alongside microservices with Jest.

### Negative / Trade-offs (Cons)
- **High Concurrency Throughput Limits**: For extreme enterprise scale ($>50,000$ RPS), a C/Go-based proxy (Kong or Envoy) delivers lower memory overhead and sub-millisecond p99 latency compared to Node.js single-threaded event loops.
- **Custom Maintenance**: Features such as canary routing, mTLS, or OAuth provider brokering require explicit code implementation rather than toggling off-the-shelf plugins.
