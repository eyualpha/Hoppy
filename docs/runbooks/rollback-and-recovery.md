# Hoppy Platform — Deployment Rollout Failure Recovery & Rollback Runbook

## 1. Overview
This runbook establishes standard operating procedures for detecting deployment failures, triggering automated rollbacks, executing manual rollbacks, and safely handling database schema evolution across all seven microservices in the `hoppy-prod` namespace.

---

## 2. Failure Detection Mechanisms

During continuous delivery via [`.github/workflows/cd.yml`](file:///home/eyu/Hoppy/.github/workflows/cd.yml) or [`scripts/deploy-k8s.sh`](file:///home/eyu/Hoppy/scripts/deploy-k8s.sh), deployment health is monitored via `kubectl rollout status` with a bounded timeout (default: 180 seconds).

A deployment is marked **FAILED** if any of the following occur:
1. **Readiness Probe Failure**: The new pod fails `/health/ready` within 200ms (due to database connection failure, unhandled startup exception, or broker unreachable).
2. **CrashLoopBackOff**: Container terminates on startup with a non-zero exit code.
3. **ImagePullBackOff / ErrImagePull**: Registry authentication failure or missing immutable SHA tag.
4. **Timeout Exceeded**: The deployment does not achieve healthy replica convergence within the 180s threshold.

---

## 3. Automated Rollback Mechanics

When [`scripts/deploy-k8s.sh`](file:///home/eyu/Hoppy/scripts/deploy-k8s.sh) detects a failed rollout:
1. It halts deployment of any subsequent services.
2. It automatically invokes `kubectl rollout undo` on the failing deployment:
   ```bash
   kubectl rollout undo deployment/<service-name> -n hoppy-prod
   ```
3. Because all Deployments configure `maxSurge: 1` and `maxUnavailable: 0`:
   - The previous healthy replica was never terminated.
   - Kubernetes immediately scales down the failing new replica and routes 100% of traffic back to the prior known-good replica.
   - Users experience **zero service downtime**.
4. The CD pipeline exits with status code 1, triggering alerts in the engineering chat/incident channel.

---

## 4. Manual Rollback Procedures

If an issue is discovered *after* a deployment has completed (e.g., a subtle runtime bug or downstream API regression):

### Step 1: Inspect Rollout History
Identify previous healthy revisions for the affected service:
```bash
kubectl rollout history deployment/<service-name> -n hoppy-prod
```
To view details of a specific revision:
```bash
kubectl rollout history deployment/<service-name> -n hoppy-prod --revision=2
```

### Step 2: Execute Immediate Rollback
Roll back to the immediately preceding revision:
```bash
kubectl rollout undo deployment/<service-name> -n hoppy-prod
```
Or roll back to a specific target revision:
```bash
kubectl rollout undo deployment/<service-name> -n hoppy-prod --to-revision=<REVISION_NUMBER>
```

### Step 3: Monitor Rollback Convergence
Verify that the rollback succeeds and all replicas report ready:
```bash
kubectl rollout status deployment/<service-name> -n hoppy-prod --timeout=120s
```

### Step 4: Verify Service Health & Logs
```bash
# Check pod status
kubectl get pods -n hoppy-prod -l app=<service-name>

# Inspect application logs
kubectl logs -n hoppy-prod -l app=<service-name> --tail=100 -f
```

---

## 5. Database Migration Rollback Strategy (The Expand-Contract Pattern)

> [!WARNING]
> Rolling back container images is instantaneous; rolling back database schemas can cause irreversible data loss if destructive changes (dropping columns or tables) are executed prematurely.

### The Expand-Contract (Parallel Run) Rule
All Prisma migrations for `user-service` and `event-service` must adhere to backward-compatible schema design:

1. **Phase 1: Expand (Additive Migration)**:
   - Add new columns as **NULLABLE** or with safe **DEFAULT** values.
   - Deploy code version $N+1$ that writes to both old and new columns, but can safely fall back to old columns.
   - *Rollback Safety*: If version $N+1$ fails and rolls back to version $N$, version $N$ continues functioning because no old columns were modified or dropped.

2. **Phase 2: Contract (Destructive Migration)**:
   - Only after version $N+1$ has run stably in production for at least one release cycle:
   - Submit a separate migration in a subsequent release to drop deprecated columns or add non-null constraints.

### Emergency Database Rollback Runbook
If a migration script itself fails during the pre-deployment migration job:
1. The migration job exits with code 1; new application workloads are **never applied**.
2. Inspect migration job logs:
   ```bash
   kubectl logs job/user-service-migration -n hoppy-prod
   ```
3. Resolve the migration lock or drift:
   ```bash
   # Connect to database via pod
   kubectl exec -it postgres-0 -n hoppy-prod -- psql -U hoppy_user -d hoppy_users
   
   # Inspect Prisma migration table
   SELECT * FROM "_prisma_migrations" ORDER BY finished_at DESC LIMIT 5;
   ```
4. If a migration is marked failed in `_prisma_migrations`, mark it resolved:
   ```bash
   npx prisma migrate resolve --rolled-back "<migration_name>"
   ```

---

## 6. Post-Incident Review Checklist

After resolving a deployment rollback:
- [ ] Tag the git commit as failed/reverted.
- [ ] Capture pod logs and describe events:
  ```bash
  kubectl describe pod -l app=<service-name> -n hoppy-prod > incident-pod-describe.txt
  ```
- [ ] Check OpenTelemetry distributed traces in Jaeger for root-cause error spans.
- [ ] File a Linear bug report linking incident logs, commit SHA, and root cause analysis.
