# 🚀 Hoppy Platform — Continuous Integration (CI) Pipeline Architecture

This document details the architecture, design principles, and operational workflow of the automated **GitHub Actions Continuous Integration (CI)** pipeline for the Hoppy polyglot monorepo.

---

## 📌 Architecture Overview

Hoppy employs a polyglot microservice architecture consisting of:

- **6 Node.js / TypeScript services** (`api-gateway`, `user-service`, `hobby-service`, `event-service`, `notification-service`, `review-service`) + `@hoppy/shared`.
- **1 Python 3.12 service** (`matching-service`).
- **Containerized Infrastructure** defined via Docker Compose (PostgreSQL 16, MongoDB 7.0, Redis 7, RabbitMQ 3.13).

The CI pipeline runs on every pull request and push to ensure code quality, type safety, test validity, and infrastructure specification compliance across all platforms before any code is merged.

```mermaid
flowchart TD
    subgraph Trigger["Pipeline Triggers"]
        T1["Push to main / develop / hoppy-*"]
        T2["Pull Request targeting main / develop"]
        T3["Manual workflow_dispatch"]
    end

    subgraph Matrix["Parallel Execution Tracks"]
        subgraph TrackNode["TypeScript Services Track (Node.js 20 & PostgreSQL 16)"]
            N1["1. Setup Node 20 & npm Cache"]
            N2["2. Install Dependencies (npm ci)"]
            N3["3. Prettier Format Verification"]
            N4["4. ESLint (--max-warnings 0)"]
            N5["5. Prisma Client Generation"]
            N6["6. PostgreSQL Migrations (prisma migrate deploy)"]
            N7["7. TypeScript Build (User & Gateway)"]
            N8["8. Jest Serial Isolated Tests (--runInBand)"]
            N1 --> N2 --> N3 --> N4 --> N5 --> N6 --> N7 --> N8
        end

        subgraph TrackPy["Matching Service Track (Python 3.12)"]
            P1["1. Setup Python 3.12 & pip Cache"]
            P2["2. Install Dependencies (pip install)"]
            P3["3. Ruff Formatting Check"]
            P4["4. Ruff Linting Check"]
            P5["5. Pytest Execution"]
            P1 --> P2 --> P3 --> P4 --> P5
        end

        subgraph TrackDocker["Infrastructure Validation Track"]
            D1["1. Checkout Repo"]
            D2["2. Validate root docker-compose.yml"]
            D3["3. Validate infra/docker-compose.yml"]
            D1 --> D2 --> D3
        end
    end

    subgraph Gate["Branch Protection Gate"]
        G1["CI Status Gate\n(Unified check for PR merges)"]
    end

    Trigger --> TrackNode
    Trigger --> TrackPy
    Trigger --> TrackDocker

    N7 --> G1
    P5 --> G1
    D3 --> G1
```

---

## ⚙️ Workflow Specification

- **Workflow File**: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml)
- **Concurrency Control**:
  ```yaml
  concurrency:
    group: ${{ github.workflow }}-${{ github.ref }}
    cancel-in-progress: true
  ```
  _New commits pushed to an open branch or pull request automatically cancel obsolete in-progress runs, saving runner minutes and providing faster feedback._

---

## 🔍 Detailed Job Breakdown

### 1. `typescript-ci`: TypeScript Services Suite

| Step                  | Action                                                      | Description                                                             |
| --------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Environment**       | `ubuntu-latest`, `node-version: 20`                         | Standardized on LTS Node 20 runtime.                                    |
| **Dependency Cache**  | `actions/setup-node` with `cache: 'npm'`                    | Caches `~/.npm` based on `package-lock.json` hash.                      |
| **Install**           | `npm ci`                                                    | Deterministic, clean installation of npm workspaces.                    |
| **Formatting**        | `npm run format:check`                                      | Prettier enforces single quotes, semicolons, and trailing commas.       |
| **Linting**           | `npm run lint`                                              | ESLint enforces strict typing and import order with `--max-warnings 0`. |
| **Prisma Generation** | `npm run prisma:generate --workspace=services/user-service` | Compiles Prisma Client schema artifacts before typechecking.            |
| **Compilation**       | `npm run build`                                             | Compiles `@hoppy/shared` first, then builds all 6 services via `tsc`.   |
| **Unit Testing**      | `npm test`                                                  | Runs Jest unit tests across workspaces with `--passWithNoTests`.        |

---

### 2. `python-ci`: Matching Service Suite

| Step                 | Action                                     | Description                                                                   |
| -------------------- | ------------------------------------------ | ----------------------------------------------------------------------------- |
| **Environment**      | `ubuntu-latest`, `python-version: '3.12'`  | Standardized on Python 3.12 runtime.                                          |
| **Dependency Cache** | `actions/setup-python` with `cache: 'pip'` | Caches pip wheel cache based on `services/matching-service/requirements.txt`. |
| **Install**          | `pip install -r requirements.txt`          | Installs FastAPI, Scikit-learn, NumPy, Redis, Pytest, and Ruff.               |
| **Formatting**       | `ruff format --check .`                    | High-performance PEP 8 formatting check.                                      |
| **Linting**          | `ruff check .`                             | Checks imports (`isort`), Pyflakes (`F`), and pycodestyle (`E`, `W`).         |
| **Unit Testing**     | `pytest`                                   | Runs unit tests configured with `pythonpath = ["."]` in `pyproject.toml`.     |

---

### 3. `infrastructure-ci`: Docker Infrastructure Validation

| Step              | Action                                                      | Description                                                                                       |
| ----------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Root Compose**  | `docker compose config --quiet`                             | Verifies syntax, volume bindings, environment wiring, and service definitions for the main stack. |
| **Infra Compose** | `docker compose -f infra/docker-compose.yml config --quiet` | Verifies syntax and networking for the standalone infrastructure compose file.                    |

---

### 4. `ci-status`: Unified Status Gate

The `ci-status` job runs with `if: always()` after all three parallel tracks complete:

```yaml
ci-status:
  name: CI Status Gate
  needs: [typescript-ci, python-ci, infrastructure-ci]
  if: always()
  runs-on: ubuntu-latest
  steps:
    - name: Verify all checks succeeded
      run: |
        if [ "${{ needs.typescript-ci.result }}" != "success" ] || \
           [ "${{ needs.python-ci.result }}" != "success" ] || \
           [ "${{ needs.infrastructure-ci.result }}" != "success" ]; then
          echo "::error::One or more CI jobs failed or were cancelled."
          exit 1
        fi
        echo "All Hoppy CI checks completed successfully!"
```

> **Why this pattern?**  
> GitHub Repository **Branch Protection Rules** only need to require a single check (`CI Status Gate`). When new jobs or matrix variations are added, branch protection settings do not need to be updated.

---

## 🛠️ Local Developer Verification Playbook

Before pushing a branch or opening a pull request, developers can replicate the exact CI checks locally:

```bash
# 1. Format check
npm run format:check

# 2. Lint check
npm run lint

# 3. Build all TypeScript workspaces
npm run build

# 4. Run TypeScript unit tests
npm test

# 5. Check Python formatting and linting (from services/matching-service)
cd services/matching-service
ruff format --check .
ruff check .
pytest
cd ../..

# 6. Validate Docker Compose specifications
docker compose config --quiet
docker compose -f infra/docker-compose.yml config --quiet

# 7. Validate Kubernetes manifests
python3 scripts/validate-k8s-manifests.py
```

---

## 🔒 Security & Vulnerability Scan Pipeline (`security-scan.yml`)

The security scan workflow runs on all PRs, pushes to `main`, and weekly via cron (`0 4 * * 1`):

1. **Dependency Audit**:
   - `npm audit --omit=dev --audit-level=critical` for Node.js services.
   - `pip-audit` for Python Matching Service dependencies.
2. **Container Image Scanning (Aqua Security Trivy)**:
   - Scans all 7 multi-stage production images for OS and library CVEs.
   - Generates SARIF reports uploaded to the GitHub Security Code Scanning tab.
   - Enforces the **Vulnerability Gate**: Hard failure on any fixable `CRITICAL` severity vulnerability (`--exit-code 1 --ignore-unfixed true`).
   - Policy detailed in [`docs/security/vulnerability-scan-policy.md`](./security/vulnerability-scan-policy.md).

---

## 🚢 Continuous Delivery & Deployment Pipeline (`cd.yml`)

The CD workflow triggers on push to the `main` branch:

```mermaid
flowchart LR
    Gate["Release Gate\n(K8s Validator)"] --> Build["Build & Push\n(Matrix 7 Services)\nTag with Commit SHA"]
    Build --> Deploy["Deploy Kubernetes\n(Run Migrations -> Update Workloads -> Check Rollout)"]
    Deploy -->|Failure| Rollback["Automated Rollback\n(kubectl rollout undo)"]
```

1. **Release Gate**: Ensures all Kubernetes manifests and configuration contracts are valid.
2. **Publishing Immutable SHA Images**:
   - Every service is packaged with multi-stage Dockerfiles.
   - Images are published to GitHub Container Registry (`ghcr.io/eyualpha/hoppy-<service>:<sha>`) with both commit SHA and `:latest` tags.
3. **Pre-Deployment Migrations**:
   - Executes single-replica Kubernetes Jobs for `user-service` and `event-service` to deploy Prisma schema updates before rolling out application pods.
4. **Zero-Downtime Rollout**:
   - Updates deployment workloads using `kubectl set image` to point to the published commit SHA image.
   - `maxSurge: 1` and `maxUnavailable: 0` ensures zero dropped requests.
5. **Rollout Verification & Automated Rollback**:
   - Executes `kubectl rollout status deployment/<service> -n hoppy-prod --timeout=180s`.
   - On timeout or readiness failure, automatically executes `kubectl rollout undo` to restore the previous known-good revision.
   - Runbook detailed in [`docs/runbooks/rollback-and-recovery.md`](./runbooks/rollback-and-recovery.md).

