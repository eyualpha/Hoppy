# Kubernetes Deployment & Backing Services Runbook

## Overview
This runbook guides operators through the provisioning and validation of persistent backing services, configurations, secrets, and database migrations in the `hoppy-prod` Kubernetes namespace (supporting SRS §§2.5, 3.2, NFR-SEC-002).

---

## 1. Prerequisites & Cluster Setup

### Supported Kubernetes Clusters
- **Local Development**: Minikube ($\ge v1.30$), Kind ($\ge v0.20$), or Docker Desktop Kubernetes.
- **Production Clouds**: AWS EKS (Kubernetes 1.28+), Google GKE (1.28+), or Azure AKS (1.28+).

### StorageClass Requirements
Stateful backing services require dynamic volume provisioning with `ReadWriteOnce` (RWO) block storage:
- **AWS EKS**: `gp3` (AWS EBS CSI driver)
- **Google GKE**: `standard-rwo` / `premium-rwo`
- **Azure AKS**: `managed-csi`
- **Local (Minikube / Kind)**: `standard` / `hostpath`

Verify your cluster's default storage class before applying stateful workloads:
```bash
kubectl get storageclass
```
Ensure at least one StorageClass is annotated with `storageclass.kubernetes.io/is-default-class: "true"`.

---

## 2. Step-by-Step Deployment Order

### Step 1: Create the `hoppy-prod` Namespace
```bash
kubectl apply -f infra/k8s/namespace.yaml
```

### Step 2: Provision Secrets (NFR-SEC-002)
> [!CAUTION]
> Never commit real production secrets to version control.

1. Copy the secret template:
   ```bash
   cp infra/k8s/secrets/app-secrets.yaml.template infra/k8s/secrets/app-secrets.yaml
   ```
2. Replace all placeholder values (`REPLACE_WITH_STRONG_*`) in `infra/k8s/secrets/app-secrets.yaml` with production-grade credentials:
   - Strong passwords for PostgreSQL, MongoDB, RabbitMQ, and Redis.
   - 32+ character high-entropy keys for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `INTERNAL_SERVICE_KEY`.
3. Apply the secret:
   ```bash
   kubectl apply -f infra/k8s/secrets/app-secrets.yaml
   ```

### Step 3: Configure Container Registry Credentials
Create the registry pull secret to pull private images from GitHub Container Registry (`ghcr.io`):
```bash
kubectl create secret docker-registry hoppy-registry-secret \
  --namespace=hoppy-prod \
  --docker-server=ghcr.io \
  --docker-username="<GITHUB_ACTOR>" \
  --docker-password="<GITHUB_TOKEN>" \
  --docker-email="<EMAIL>"
```

### Step 4: Apply ConfigMaps
Deploy global service routing URLs, port definitions, telemetry configurations, and database init scripts:
```bash
kubectl apply -f infra/k8s/configmaps/app-config.yaml
```

### Step 5: Deploy Stateful Backing Services
Deploy the persistent StatefulSets and ClusterIP services for PostgreSQL, MongoDB, RabbitMQ, and Redis:
```bash
kubectl apply -f infra/k8s/statefulsets/postgres.yaml
kubectl apply -f infra/k8s/statefulsets/mongo.yaml
kubectl apply -f infra/k8s/statefulsets/rabbitmq.yaml
kubectl apply -f infra/k8s/statefulsets/redis.yaml
```

Wait for all backing pods to report healthy readiness:
```bash
kubectl rollout status statefulset/postgres -n hoppy-prod --timeout=120s
kubectl rollout status statefulset/mongodb -n hoppy-prod --timeout=120s
kubectl rollout status statefulset/rabbitmq -n hoppy-prod --timeout=120s
kubectl rollout status statefulset/redis -n hoppy-prod --timeout=120s
```

### Step 6: Execute Database Migration Jobs
Execute Prisma schema migrations prior to deploying application services to avoid concurrency deadlocks:
```bash
kubectl apply -f infra/k8s/jobs/user-service-migration.yaml
kubectl wait --for=condition=complete job/user-service-migration -n hoppy-prod --timeout=120s

kubectl apply -f infra/k8s/jobs/event-service-migration.yaml
kubectl wait --for=condition=complete job/event-service-migration -n hoppy-prod --timeout=120s
```

---

## 3. Backing Service Connectivity & Verification

| Service | Internal DNS | Port(s) | Health Check Command |
| :--- | :--- | :--- | :--- |
| **PostgreSQL** | `postgres.hoppy-prod.svc.cluster.local` | 5432 | `pg_isready -U hoppy_user -d hoppy_users` |
| **MongoDB** | `mongodb.hoppy-prod.svc.cluster.local` | 27017 | `mongosh --eval "db.adminCommand('ping')"` |
| **RabbitMQ** | `rabbitmq.hoppy-prod.svc.cluster.local` | 5672 (AMQP), 15672 (Mgmt) | `rabbitmq-diagnostics -q ping` |
| **Redis** | `redis.hoppy-prod.svc.cluster.local` | 6379 | `redis-cli -a "$REDIS_PASSWORD" ping` |

### Verifying Database-per-Service Isolation
1. **PostgreSQL Multi-Database Initialization**:
   ```bash
   kubectl exec -it postgres-0 -n hoppy-prod -- psql -U hoppy_user -l
   ```
   *Expected Output*: Both `hoppy_users` and `hoppy_events` databases exist with `hoppy_user` ownership.

2. **MongoDB Database Isolation**:
   ```bash
   kubectl exec -it mongodb-0 -n hoppy-prod -- mongosh -u hoppy_mongo -p "$MONGO_PASSWORD" --eval "show dbs"
   ```
   *Expected Output*: Separate logical databases `hoppy_hobbies`, `hoppy_reviews`, and `hoppy_notifications`.

3. **Redis Compatibility (Node `ioredis` & Python `redis-py`)**:
   - Connection URL: `redis://:<password>@redis.hoppy-prod.svc.cluster.local:6379/0`
   - Node.js API Gateway connects via `ioredis` for sliding-window rate limiting (`rl:*`).
   - Python Matching Service connects via `redis.asyncio` for vector scoring caches (`rec:hobbies:*`) and user interest sets (`user:interests:*`).

### Verifying Data Persistence Across Pod Replacement
To verify that data survives pod eviction:
```bash
# 1. Insert a test key in Redis
kubectl exec -it redis-0 -n hoppy-prod -- redis-cli -a "$REDIS_PASSWORD" set test:persisted "hoppy-ok"

# 2. Delete the pod to simulate node failure or pod eviction
kubectl delete pod redis-0 -n hoppy-prod

# 3. Wait for StatefulSet to recreate the pod
kubectl wait --for=condition=ready pod/redis-0 -n hoppy-prod --timeout=60s

# 4. Verify key remains intact from the persistent volume
kubectl exec -it redis-0 -n hoppy-prod -- redis-cli -a "$REDIS_PASSWORD" get test:persisted
```
*Expected Output*: `"hoppy-ok"`.

---

## 4. Application Workload Deployment & Verification

### Step 7: Deploy Application Services
Create ClusterIP service endpoints for all seven components:
```bash
kubectl apply -f infra/k8s/services/api-gateway.yaml
kubectl apply -f infra/k8s/services/user-service.yaml
kubectl apply -f infra/k8s/services/hobby-service.yaml
kubectl apply -f infra/k8s/services/event-service.yaml
kubectl apply -f infra/k8s/services/notification-service.yaml
kubectl apply -f infra/k8s/services/matching-service.yaml
kubectl apply -f infra/k8s/services/review-service.yaml
```

### Step 8: Deploy Application Workloads (Deployments)
Roll out all microservices with initial 2 replicas and `maxUnavailable: 0` strategy:
```bash
kubectl apply -f infra/k8s/deployments/api-gateway.yaml
kubectl apply -f infra/k8s/deployments/user-service.yaml
kubectl apply -f infra/k8s/deployments/hobby-service.yaml
kubectl apply -f infra/k8s/deployments/event-service.yaml
kubectl apply -f infra/k8s/deployments/notification-service.yaml
kubectl apply -f infra/k8s/deployments/matching-service.yaml
kubectl apply -f infra/k8s/deployments/review-service.yaml
```

Wait for all deployments to achieve 2/2 ready pods:
```bash
kubectl rollout status deployment/api-gateway -n hoppy-prod --timeout=120s
kubectl rollout status deployment/user-service -n hoppy-prod --timeout=120s
kubectl rollout status deployment/hobby-service -n hoppy-prod --timeout=120s
kubectl rollout status deployment/event-service -n hoppy-prod --timeout=120s
kubectl rollout status deployment/notification-service -n hoppy-prod --timeout=120s
kubectl rollout status deployment/matching-service -n hoppy-prod --timeout=120s
kubectl rollout status deployment/review-service -n hoppy-prod --timeout=120s
```

### Step 9: Deploy Ingress & TLS Termination
Ensure NGINX Ingress Controller is installed, then deploy HTTPS ingress routing:
```bash
kubectl apply -f infra/k8s/ingress/ingress.yaml
```

Verify Ingress status and assigned IP/hostname:
```bash
kubectl get ingress hoppy-ingress -n hoppy-prod
```

### Step 10: Deploy Horizontal Pod Autoscalers (HPAs)
Deploy autoscalers for high-throughput components:
```bash
kubectl apply -f infra/k8s/hpa/event-service-hpa.yaml
kubectl apply -f infra/k8s/hpa/user-service-hpa.yaml
```

---

## 5. Metrics-Server Verification & Autoscaling

The HPAs rely on `metrics.k8s.io` API. Ensure `metrics-server` is installed and reporting metrics:

```bash
# 1. Verify metrics-server API registration
kubectl get apiservice v1beta1.metrics.k8s.io

# 2. Check cluster resource utilization
kubectl top nodes
kubectl top pods -n hoppy-prod

# 3. Verify HPA status
kubectl get hpa -n hoppy-prod
```
*Expected Output*:
```
NAME                REFERENCE                  TARGETS         MINPODS   MAXPODS   REPLICAS   AGE
event-service-hpa   Deployment/event-service   cpu: 12%/70%    2         10        2          5m
user-service-hpa    Deployment/user-service    cpu: 8%/70%     2         8         2          5m
```

If metrics display `<unknown>`, install or enable `metrics-server`:
- **Minikube**: `minikube addons enable metrics-server`
- **Standard Kubernetes**:
  ```bash
  kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
  ```

---

## 6. Zero-Downtime Rolling Update & Readiness Verification

### Zero-Downtime Verification
Test that deploying a new image version does not drop connections:
```bash
# Start a continuous curl loop against the Gateway
while true; do curl -s -o /dev/null -w "%{http_code}\n" https://api.hoppy.dev/health; sleep 0.1; done

# In another terminal, trigger a rolling restart
kubectl rollout restart deployment/event-service -n hoppy-prod
kubectl rollout status deployment/event-service -n hoppy-prod
```
*Expected Behavior*: Continuous HTTP 200 responses with zero dropped requests or 502/503 errors.

### Readiness Probe Isolation Test
When a backing dependency (e.g. database) fails:
1. The container's `/health/ready` probe begins returning 503 within 200ms.
2. Kubernetes marks the pod `Ready: False`.
3. The pod is instantly removed from the Service Endpoints list, preventing requests from being routed to it while keeping the process running for diagnostic inspection.

---

## 7. Cluster Provider Selection & Prerequisite Decision Matrix

Deploying Hoppy does not assume a specific proprietary cloud purchase. Operators can select their cluster target based on the following decision rubric:

| Environment | Recommended Cluster | StorageClass | Ingress Controller | Metrics Server | Estimated Cost |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Local Development** | **Minikube** or **Kind** | `standard` (hostpath) | `minikube addons enable ingress` | `minikube addons enable metrics-server` | **$0.00** |
| **AWS Cloud** | **Amazon EKS** | `gp3` (EBS CSI driver) | AWS Load Balancer Controller / Ingress-NGINX | metrics-server helm chart | ~$150+/month |
| **GCP Cloud** | **Google GKE** | `standard-rwo` | GKE Ingress / Ingress-NGINX | Built-in Google Cloud Monitoring | ~$140+/month |
| **Azure Cloud** | **Azure AKS** | `managed-csi` | Application Gateway / Ingress-NGINX | Built-in Azure Monitor | ~$130+/month |

