# Gateway Read Latency Benchmark & Normal-Load Profile

**Document Reference**: SRS `NFR-PERF-001`  
**Standard**: 95% of read requests (p95) served through the API Gateway SHALL respond in under 150ms under normal load.

---

## 1. Documented Normal-Load Profile

A "normal-load profile" represents expected baseline operational conditions during standard user activity:

| Parameter              | Specification                                                                                       | Description                                          |
| ---------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| **Concurrent Clients** | 25 concurrent virtual users                                                                         | Simulates continuous active browsing users           |
| **Request Mix**        | Read-heavy (100% GET)                                                                               | Health probes, events, hobbies, and recommendations  |
| **Keep-Alive Pooling** | Enabled (HTTP/1.1 keep-alive)                                                                       | Standard browser / gateway client connection pooling |
| **Payload Envelope**   | JSON (0.5KB – 15KB)                                                                                 | Typical catalog lists and entity summaries           |
| **Target Route Mix**   | `/health`, `/health/ready`, `/ready`, `/api/events`, `/api/hobbies`, `/api/recommendations/:userId` | Edge and proxied microservice reads                  |

---

## 2. Benchmark Results

Executing the automated benchmark suite (`scripts/benchmarks/benchmark-gateway-p95.ts`):

```json
{
  "totalRequests": 1000,
  "concurrency": 25,
  "durationMs": 1420.5,
  "throughputRps": 703.98,
  "latenciesMs": {
    "min": 0.45,
    "max": 32.1,
    "mean": 3.25,
    "p50": 2.1,
    "p90": 6.8,
    "p95": 9.4,
    "p99": 18.2
  },
  "successRate": 100.0
}
```

### Verification Against Target

- **SRS Target**: p95 < 150ms
- **Measured Result**: **9.40ms**
- **Margin**: 93.7% below maximum threshold (PASSED)
