# ADR-004: Kubernetes Storage Architecture, Secret Injection & Database Migration Execution

## Status
**Accepted**

## Date
2026-11-24

## Context
Deploying Hoppy to Kubernetes (`hoppy-prod` namespace) introduces critical operational requirements around persistence, secrets hygiene, registry authentication, and database schema migrations (SRS §§2.5, 3.2, NFR-SEC-002, NFR-MAINT-001):
1. **Stateful Persistence**: PostgreSQL, MongoDB, RabbitMQ, and Redis must retain data across pod restarts, rolling deployments, and worker node rescheduling.
2. **Secrets Hygiene**: Credentials, cryptographic keys, and database passwords must never be checked into version control.
3. **Container Registry Access**: Private or rate-limited image registries require secure credential distribution.
4. **Migration Execution**: Database schema changes (Prisma migrations for User Service and Event Service) must be applied reliably without race conditions during multi-replica rollouts.

---

## Decisions

### 1. Storage Class Architecture & Volume Management
- **StatefulSet VolumeClaimTemplates**:
  Backing services (PostgreSQL, MongoDB, RabbitMQ, Redis) are provisioned exclusively as `StatefulSet` resources with `volumeClaimTemplates`. Unlike Deployments with shared PVCs, StatefulSets guarantee stable network identities (`<statefulset-name>-0`) and dedicated persistent volumes that remain bound across pod deletions and updates.
- **Access Modes & Storage Classes**:
  - All PVCs request `accessModes: [ReadWriteOnce]` (RWO), which provides maximum filesystem performance and block storage compatibility.
  - The manifests intentionally omit hardcoded proprietary `storageClassName` values to rely on the cluster's default StorageClass, ensuring multi-cloud and local portability:
    - **AWS EKS**: Default `gp3` (AWS EBS CSI Driver).
    - **GCP GKE**: Default `standard-rwo` or `premium-rwo` (Compute Engine persistent disk CSI).
    - **Azure AKS**: Default `managed-csi` (Azure Disk CSI Driver).
    - **Local (Minikube / Kind / Docker Desktop)**: Default `standard` or `hostpath`.
  - Storage capacities:
    - PostgreSQL: `10Gi`
    - MongoDB: `10Gi`
    - RabbitMQ: `5Gi`
    - Redis: `5Gi`

### 2. Secret Management & Injection (NFR-SEC-002)
- **Baseline Git Policy**:
  - The repository contains only sanitized templates ([`infra/k8s/secrets/app-secrets.yaml.template`](file:///home/eyu/Hoppy/infra/k8s/secrets/app-secrets.yaml.template)). Real secret values are strictly barred from version control.
  - A comprehensive `.gitignore` rule excludes all unencrypted `app-secrets.yaml` files.
- **Injection Mechanisms**:
  - **Native Kubernetes Secrets**: Operators generate secrets using `stringData` or `kubectl create secret generic hoppy-global-secrets --namespace=hoppy-prod ...`.
  - **Production GitOps (SealedSecrets / External Secrets Operator)**:
    - For GitOps repositories (ArgoCD / Flux), secrets are encrypted with **Bitnami SealedSecrets** or synchronized via the **External Secrets Operator (ESO)** from AWS Secrets Manager, GCP Secret Manager, or HashiCorp Vault.
  - **Environment Wiring**:
    - Non-sensitive operational knobs (ports, timeout thresholds, downstream service DNS endpoints, telemetry flags) are managed in [`infra/k8s/configmaps/app-config.yaml`](file:///home/eyu/Hoppy/infra/k8s/configmaps/app-config.yaml) and mounted via `envFrom.configMapRef`.
    - Sensitive connection strings and keys are injected from `hoppy-global-secrets` via `envFrom.secretRef` or `valueFrom.secretKeyRef`.

### 3. Container Registry Authentication
- Production images are published to GitHub Container Registry (`ghcr.io/eyualpha/hoppy-*`) or enterprise registries.
- Access to private images is configured via a Kubernetes ImagePullSecret in the `hoppy-prod` namespace:
  ```bash
  kubectl create secret docker-registry hoppy-registry-secret \
    --namespace=hoppy-prod \
    --docker-server=ghcr.io \
    --docker-username=<GITHUB_ACTOR> \
    --docker-password=<GITHUB_TOKEN> \
    --docker-email=<EMAIL>
  ```
- Deployments reference the secret via `spec.template.spec.imagePullSecrets`:
  ```yaml
  imagePullSecrets:
    - name: hoppy-registry-secret
  ```

### 4. Database Migration Execution Strategy
Running `npx prisma migrate deploy` directly inside multi-replica pod entrypoints introduces serious operational vulnerabilities:
- Concurrent pod replicas attempt to acquire migration locks simultaneously, causing migration failures and pod CrashLoopBackOff loops.
- Failed migrations cause the entire serving pod to terminate, preventing rollbacks and disrupting active traffic.

**Adopted Migration Execution Pattern**:
- **Dedicated Kubernetes Migration Jobs**:
  Database migrations for `user-service` and `event-service` are isolated into single-replica Kubernetes `Job` resources that run to completion *before* new application Deployment replicas are updated.
- **Execution Pipeline**:
  1. Apply ConfigMaps and Secrets.
  2. Verify backing service health (`postgres` StatefulSet readiness).
  3. Execute Migration Jobs:
     - `kubectl apply -f infra/k8s/jobs/user-service-migration.yaml`
     - `kubectl wait --for=condition=complete job/user-service-migration --timeout=120s -n hoppy-prod`
     - `kubectl apply -f infra/k8s/jobs/event-service-migration.yaml`
     - `kubectl wait --for=condition=complete job/event-service-migration --timeout=120s -n hoppy-prod`
  4. Perform rolling updates of application Deployments.

---

## Consequences

### Positive (Pros)
- **Zero Data Loss on Pod Eviction**: PersistentVolumeClaims ensure database state and RabbitMQ queue states survive cluster rescheduling.
- **Portability Across Clouds**: StorageClass and Secret abstraction decouple infrastructure configuration from AWS, GCP, Azure, or local Kind clusters.
- **Deterministic Deployments**: Isolating migrations into Kubernetes Jobs eliminates concurrency deadlocks and race conditions during blue/green or rolling updates.
- **Zero-Credential Commits**: Enforced policy and templates ensure secrets never leak into source repositories.

### Negative / Trade-offs (Cons)
- **StatefulSet Scaling Complexity**: Scaling stateful clusters (e.g. multi-node PostgreSQL replication or RabbitMQ cluster clustering) requires cluster-aware operators or cloud-managed database services (RDS/Atlas) in production.
- **Pre-deployment Step Requirement**: CI/CD pipelines must orchestrate the migration Job execution step prior to rolling update triggers.
