# ADR-005: Kubernetes Workload Architecture, Ingress Routing & Autoscaling Policies

## Status
**Accepted**

## Date
2026-11-24

## Context
Deploying the complete Hoppy platform onto Kubernetes (`hoppy-prod` namespace) requires standardizing the runtime topology for all seven microservices (`api-gateway`, `user-service`, `hobby-service`, `event-service`, `notification-service`, `matching-service`, and `review-service`). Key architectural questions include:
1. **Zero-Downtime Rollouts**: Ensuring zero service unavailability during continuous deployments.
2. **Readiness Probe Mechanics**: Isolating failing or initializing pods before traffic is routed.
3. **Edge Ingress & HTTPS**: Terminating TLS securely at the cluster perimeter while enforcing request body limits and rate limiting.
4. **Horizontal Pod Autoscaling**: Sizing min/max bounds and utilization thresholds for high-volume services (`event-service` and `user-service`), specifically taking database connection limits into account.
5. **Cluster Selection & Portability**: Avoiding implicit proprietary cloud assumptions and supporting local bare-metal/kind/minikube validation alongside managed cloud Kubernetes.

---

## Decisions

### 1. Zero-Downtime Rolling Update Strategy (`maxUnavailable: 0`)
All seven application `Deployment` manifests configure:
```yaml
strategy:
  type: RollingUpdate
  rollingUpdate:
    maxSurge: 1
    maxUnavailable: 0
```
- **Rationale**: Setting `maxUnavailable: 0` guarantees that during an update, Kubernetes starts new pods (`maxSurge: 1`) and keeps all existing healthy replicas in service until the new pod's `readinessProbe` succeeds.
- **Readiness Integration**:
  - Every Node.js and Python container defines both `/health` (process liveness) and `/health/ready` (dependency readiness).
  - When readiness fails (e.g. database down, downstream broker partitioned, or initial warm-up), the Kubernetes Endpoints controller removes the pod's IP from the Service endpoint list.
  - Traffic is routed only to pods with verified backing connectivity, preventing 502/503 errors during pod startup or rolling upgrades.

### 2. HTTPS Edge Ingress & Controller-Specific Controls
- **Ingress Controller**: Standard **NGINX Ingress Controller** (`ingressClassName: nginx`).
- **TLS Termination & cert-manager**:
  - Annotated with `cert-manager.io/cluster-issuer: letsencrypt-prod`.
  - TLS secret `hoppy-api-tls` bound to host `api.hoppy.dev`.
- **Verified Controller Controls**:
  - `nginx.ingress.kubernetes.io/proxy-body-size: "10m"`: Accommodates user avatar uploads and event asset payloads up to 10MB without 413 Payload Too Large errors.
  - `nginx.ingress.kubernetes.io/limit-rps: "100"`: Caps sustained ingress traffic per IP to 100 requests/second at the edge, protecting the internal gateway from Layer 7 flooding.
  - `nginx.ingress.kubernetes.io/limit-connections: "20"`: Limits concurrent TCP connections per IP.
  - `nginx.ingress.kubernetes.io/ssl-redirect: "true"`: Automatically redirects HTTP requests to HTTPS.

### 3. Horizontal Pod Autoscaler (HPA) Sizing & Policies
Using `autoscaling/v2` backed by Kubernetes `metrics-server`:

#### Event Service HPA (`infra/k8s/hpa/event-service-hpa.yaml`)
- **Scaling Bounds**: `minReplicas: 2`, `maxReplicas: 10`.
- **Target**: `70%` average CPU utilization.
- **Justification**: Event queries (Haversine geospatial calculations, attendee list validations, concurrent RSVPs) are CPU-bound. Autoscaling up to 10 replicas handles ticket sale rushes and event discovery traffic spikes.

#### User Service HPA (`infra/k8s/hpa/user-service-hpa.yaml`)
- **Scaling Bounds**: `minReplicas: 2`, `maxReplicas: 8`.
- **Target**: `70%` average CPU utilization and `80%` average Memory utilization.
- **Connection Budget Justification**:
  - User Service uses Prisma with connection pooling configured between 5 and 20 connections per pod.
  - PostgreSQL max connections is set to 200.
  - Bounding User Service at 8 replicas ensures peak connection consumption remains $\le 160$ connections ($8 \times 20$), leaving adequate capacity for Event Service migration jobs and administrative connections without database exhaustion.
- **Scale-Down Stabilization**:
  - Configured with `stabilizationWindowSeconds: 300` (5 minutes) to avoid thrashing/flapping during bursty traffic cycles.

### 4. Cluster Selection & Deployment Target Decoupling
- **Cluster Decision**:
  - Production deployments support any CNCF-certified Kubernetes 1.28+ cluster (AWS EKS, GCP GKE, Azure AKS).
  - Local validation uses **Minikube** or **Kind** (Kubernetes in Docker) with `metrics-server` and `ingress-nginx` addons enabled.
  - Manifests deliberately use standard `networking.k8s.io/v1` and `autoscaling/v2` APIs without proprietary cloud annotations or hardcoded vendor extensions.

---

## Consequences

### Positive (Pros)
- **Zero Traffic Dropped**: `maxUnavailable: 0` plus bounded readiness probes guarantees zero downtime during continuous deployments.
- **Elastic Capacity**: Automatically handles sudden event discovery spikes without over-provisioning baseline idle resources.
- **Protected Database Tier**: Strict HPA upper bounds prevent microservice pods from overloading PostgreSQL or MongoDB connection pools.
- **Edge Layer 7 Security**: Centralized TLS termination and ingress rate controls shield internal ClusterIP networks.

### Negative / Trade-offs (Cons)
- **Metrics-Server Requirement**: HPAs require `metrics-server` to be installed and operational in the cluster; clusters without metrics-server will show `<unknown>` for CPU metrics.
- **Node Capacity Constraint**: Autoscaling up to 10 replicas per service requires the underlying cluster nodes (or Cluster Autoscaler / Karpenter) to have sufficient compute resources.
