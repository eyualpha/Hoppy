# Core Read Availability SLO & Measurement Runbook

**Document Reference**: SRS `NFR-REL-002`  
**Specification**: The core read APIs SHALL maintain an availability SLA of 99.9% uptime excluding scheduled maintenance windows.

---

## 1. Executive Summary & The "Short Test" Fallacy

### Why Short Synthetic Tests Cannot Claim an SLA

In distributed systems engineering, a test running for seconds, minutes, or hours cannot prove or claim a **99.9% ("Three Nines") Availability SLA**:

1. **Time Horizon Discrepancy**: A 99.9% availability target over a standard 30-day rolling observation window permits at most:
   $$\text{Allowed Downtime} = 30 \text{ days} \times 24 \text{ hours} \times 60 \text{ minutes} \times (1 - 0.999) = 43.2 \text{ minutes}$$
2. **Statistical Significance**: A load test executing 100,000 requests without an error over 10 minutes demonstrates transient functional capacity, not availability over time. Availability accounts for unpredictable real-world events: rolling cluster updates, network partition blips, dependency restarts, OS kernel updates, hardware faults, and unexpected traffic spikes.
3. **Formal Requirement**: An SLA/SLO claim requires continuous measurement over a 30-day rolling window backed by Prometheus telemetry, explicit error budget tracking, and formalized exclusion criteria for scheduled maintenance.

---

## 2. Service Level Definitions (SLI / SLO)

### Core Read Endpoints Scope

The core read APIs defined by SRS `NFR-REL-002` encompass all non-mutating (`GET`) discovery and lookup routes:

- `/api/events` (and `/api/events/:id`, `/api/events/nearby`)
- `/api/hobbies` (and `/api/hobbies/:id`, `/api/categories`)
- `/api/recommendations/:userId` (including graceful fallback responses)
- `/api/users/:id` (public profiles)

_Excluded from core reads_: Mutation routes (`POST`, `PUT`, `PATCH`, `DELETE`), administrative maintenance routes, and asynchronous event consumers.

### Service Level Indicator (SLI) Formula

An HTTP read request is evaluated at the API Gateway ingress edge.

$$\text{SLI} = \frac{\sum \text{Successful Core Read Requests (HTTP } 2xx, 3xx, 4xx)}{\sum \text{Total Core Read Requests}}$$

> **Engineering Principle: Why 4xx Statuses are Successful for Availability**  
> Client errors (e.g. `400 Bad Request`, `401 Unauthorized`, `404 Not Found`) indicate that the API Gateway and underlying services successfully processed the request and enforced business and security invariants. Only unhandled server-side exceptions (`500 Internal Server Error`, `502 Bad Gateway`, `503 Service Unavailable`, `504 Gateway Timeout`) or dropped requests constitute availability failures.

### Scheduled Maintenance Exclusion Criteria

Per SRS `NFR-REL-002`, downtime occurring during **scheduled maintenance windows** is excluded from SLA penalties provided:

1. The maintenance window was announced at least 48 hours in advance to stakeholders.
2. Ingress traffic during the window is tagged with HTTP header `X-Maintenance-Mode: true` or suppressed from the Prometheus SLI recording window using Alertmanager silences / recording rule blackout intervals.
3. Total scheduled maintenance does not exceed 4 hours per calendar month.

---

## 3. Prometheus Metric Instrumentation & Recording Rules

The API Gateway exports Prometheus metrics via `@hoppy/shared` metrics middleware at `/metrics`:

- Counter: `http_requests_total{service="api-gateway", method="GET", route="/api/events", status="200"}`
- Histogram: `http_request_duration_seconds_bucket`

### PromQL Recording Rules (`prometheus.rules.yml`)

To compute rolling 30-day availability without heavy on-demand aggregations, the following Prometheus recording rules are provisioned:

```yaml
groups:
  - name: hoppy_availability_slo
    interval: 30s
    rules:
      # 1. Total Core Read Traffic Rate (excluding maintenance windows)
      - record: hoppy:core_reads:total_rate
        expr: >
          sum(rate(http_requests_total{
            service="api-gateway",
            method="GET",
            route=~"/api/(events|hobbies|categories|recommendations|users).*",
            maintenance!="true"
          }[5m]))

      # 2. Server Error Rate (HTTP 5xx) on Core Reads
      - record: hoppy:core_reads:error_rate
        expr: >
          sum(rate(http_requests_total{
            service="api-gateway",
            method="GET",
            status=~"5..",
            route=~"/api/(events|hobbies|categories|recommendations|users).*",
            maintenance!="true"
          }[5m]))

      # 3. Instantaneous Core Read Availability Percentage (5m window)
      - record: hoppy:core_reads:availability_5m
        expr: >
          1 - (
            hoppy:core_reads:error_rate
            /
            clamp_min(hoppy:core_reads:total_rate, 0.001)
          )

      # 4. Rolling 30-Day Cumulative Availability Percentage
      - record: hoppy:core_reads:availability_30d
        expr: >
          1 - (
            sum(increase(http_requests_total{
              service="api-gateway",
              method="GET",
              status=~"5..",
              route=~"/api/(events|hobbies|categories|recommendations|users).*",
              maintenance!="true"
            }[30d]))
            /
            clamp_min(sum(increase(http_requests_total{
              service="api-gateway",
              method="GET",
              route=~"/api/(events|hobbies|categories|recommendations|users).*",
              maintenance!="true"
            }[30d])), 1)
          )
```

---

## 4. Multi-Window Multi-Burn-Rate Alerting

Following Google SRE best practices, alerts are not triggered on single transient spikes. Instead, alerts fire when the **Error Budget Burn Rate** indicates that the 99.9% budget will be depleted prematurely.

For an SLO of 99.9%, the total error budget is **0.1%** ($0.001$).

- **Burn Rate 1**: Consumes 100% of budget over 30 days.
- **Burn Rate 14.4**: Consumes 2% of budget in 1 hour (Requires immediate page).
- **Burn Rate 6**: Consumes 5% of budget in 6 hours (Ticket / daytime alert).

### Alertmanager Rules

```yaml
groups:
  - name: hoppy_slo_alerts
    rules:
      - alert: CoreReadErrorBudgetBurningFast
        expr: >
          (
            sum(rate(http_requests_total{service="api-gateway", method="GET", status=~"5..", route=~"/api/(events|hobbies|categories|recommendations|users).*"}[1h]))
            /
            sum(rate(http_requests_total{service="api-gateway", method="GET", route=~"/api/(events|hobbies|categories|recommendations|users).*"}[1h]))
          ) > (14.4 * 0.001)
          and
          (
            sum(rate(http_requests_total{service="api-gateway", method="GET", status=~"5..", route=~"/api/(events|hobbies|categories|recommendations|users).*"}[5m]))
            /
            sum(rate(http_requests_total{service="api-gateway", method="GET", route=~"/api/(events|hobbies|categories|recommendations|users).*"}[5m]))
          ) > (14.4 * 0.001)
        for: 2m
        labels:
          severity: page
          tier: core-platform
        annotations:
          summary: 'Core Read API error budget burning at 14.4x (>2% consumed in 1 hour)'
          description: 'High rate of 5xx errors on Gateway core read routes. Immediate investigation required.'

      - alert: CoreReadErrorBudgetBurningSlow
        expr: >
          (
            sum(rate(http_requests_total{service="api-gateway", method="GET", status=~"5..", route=~"/api/(events|hobbies|categories|recommendations|users).*"}[6h]))
            /
            sum(rate(http_requests_total{service="api-gateway", method="GET", route=~"/api/(events|hobbies|categories|recommendations|users).*"}[6h]))
          ) > (6 * 0.001)
          and
          (
            sum(rate(http_requests_total{service="api-gateway", method="GET", status=~"5..", route=~"/api/(events|hobbies|categories|recommendations|users).*"}[30m]))
            /
            sum(rate(http_requests_total{service="api-gateway", method="GET", route=~"/api/(events|hobbies|categories|recommendations|users).*"}[30m]))
          ) > (6 * 0.001)
        for: 15m
        labels:
          severity: ticket
          tier: core-platform
        annotations:
          summary: 'Core Read API error budget burning at 6x (>5% consumed in 6 hours)'
          description: 'Persistent elevated error rate on Gateway core read routes.'
```

---

## 5. Monthly SLA Reporting & Compliance Certification

At the end of each billing/calendar cycle (e.g. 1st of each month):

1. **Query Historical SLO**:
   Run the PromQL query:
   ```promql
   hoppy:core_reads:availability_30d * 100
   ```
2. **Review Incident Deductions**:
   - Compare any downtime incidents against the approved Scheduled Maintenance Log.
   - Any approved maintenance period tagged in Alertmanager or with `maintenance="true"` is excluded from the denominator.
3. **Generate Compliance Statement**:
   - If `availability_30d >= 99.9%`: Certified Compliant with SRS `NFR-REL-002`.
   - If `availability_30d < 99.9%`: Post-Mortem required within 5 business days, detailing root cause, MTTR, and engineering remediation tickets.
