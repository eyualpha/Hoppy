# Phase 5 — DevOps, Cloud Deployment & Portfolio Polish (Weeks 9–10)

> **Goal**: Turn the Hoppy microservices platform into an enterprise-ready showcase through **Kubernetes Manifests (K8s)**, **Automated CI/CD with GitHub Actions**, **Multi-stage Docker builds**, formal **Architecture Decision Records (ADRs)**, and a battle-tested **Portfolio & System Design Interview Strategy**.

---

## 📋 Objectives & Learning Milestones

- [ ] **Kubernetes Orchestration**: Declarative manifests for Deployments, ClusterIP Services, Ingress, StatefulSets, and Horizontal Pod Autoscalers (HPA).
- [ ] **Production Multi-Stage Docker Builds**: Lean containers under 150MB with non-root security.
- [ ] **Automated GitHub Actions CI/CD**: Parallel testing matrix, image scanning, and automated deployment.
- [ ] **Architecture Decision Records (ADRs)**: Documenting trade-offs with rigor.
- [ ] **Portfolio Presentation Strategy**: Articulating trade-offs and architecture during system design interviews.

---

## 📂 Phase 5 Directory Structure

```
Hoppy/
├── infra/
│   ├── k8s/
│   │   ├── namespace.yaml
│   │   ├── configmaps/
│   │   │   └── app-config.yaml
│   │   ├── secrets/
│   │   │   └── app-secrets.yaml.template
│   │   ├── deployments/
│   │   │   ├── api-gateway.yaml
│   │   │   ├── user-service.yaml
│   │   │   ├── hobby-service.yaml
│   │   │   ├── event-service.yaml
│   │   │   ├── matching-service.yaml
│   │   │   └── notification-service.yaml
│   │   ├── services/
│   │   │   └── *.yaml
│   │   ├── statefulsets/
│   │   │   ├── postgres.yaml
│   │   │   ├── mongo.yaml
│   │   │   └── rabbitmq.yaml
│   │   ├── ingress/
│   │   │   └── ingress.yaml
│   │   └── hpa/
│   │       ├── user-service-hpa.yaml
│   │       └── event-service-hpa.yaml
├── docs/
│   └── adr/
│       ├── ADR-001-rabbitmq-over-kafka.md
│       ├── ADR-002-database-per-service-eventual-consistency.md
│       └── ADR-003-custom-express-gateway-vs-kong.md
├── .github/
│   └── workflows/
│       ├── ci.yml
│       ├── cd.yml
│       └── security-scan.yml
└── README.md
```

---

## 1. Production Multi-Stage Dockerfile (Standardized Template)

Used across all TypeScript services (e.g., `services/event-service/Dockerfile`):

```dockerfile
# ==========================================
# STAGE 1: Build & Compile TypeScript
# ==========================================
FROM node:20-alpine AS builder

WORKDIR /usr/src/app

COPY package*.json ./
COPY tsconfig*.json ./
RUN npm ci

COPY prisma ./prisma/
RUN npx prisma generate

COPY src ./src
RUN npm run build

# Remove development dependencies to keep artifacts clean
RUN npm prune --production

# ==========================================
# STAGE 2: Minimal Production Runtime
# ==========================================
FROM node:20-alpine AS runner

WORKDIR /usr/src/app

# Run as non-root user for container security
USER node

ENV NODE_ENV=production
ENV PORT=4003

# Copy only production dependencies and compiled JS
COPY --chown=node:node --from=builder /usr/src/app/node_modules ./node_modules
COPY --chown=node:node --from=builder /usr/src/app/dist ./dist
COPY --chown=node:node --from=builder /usr/src/app/prisma ./prisma
COPY --chown=node:node --from=builder /usr/src/app/package*.json ./

EXPOSE 4003

CMD ["node", "dist/index.js"]
```

---

## 2. Kubernetes Manifests (`infra/k8s`)

### `infra/k8s/namespace.yaml`
```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: hoppy-prod
```

### Event Service Deployment (`infra/k8s/deployments/event-service.yaml`)
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: event-service
  namespace: hoppy-prod
  labels:
    app: event-service
spec:
  replicas: 2
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  selector:
    matchLabels:
      app: event-service
  template:
    metadata:
      labels:
        app: event-service
    spec:
      containers:
        - name: event-service
          image: ghcr.io/yourusername/hoppy-event-service:latest
          imagePullPolicy: IfNotPresent
          ports:
            - containerPort: 4003
          envFrom:
            - configMapRef:
                name: hoppy-global-config
            - secretRef:
                name: hoppy-global-secrets
          resources:
            requests:
              cpu: "100m"
              memory: "128Mi"
            limits:
              cpu: "500m"
              memory: "512Mi"
          livenessProbe:
            httpGet:
              path: /health
              port: 4003
            initialDelaySeconds: 15
            periodSeconds: 10
          readinessProbe:
            httpGet:
              path: /health/ready
              port: 4003
            initialDelaySeconds: 10
            periodSeconds: 5
```

### Event Service Service (`infra/k8s/services/event-service.yaml`)
```yaml
apiVersion: v1
kind: Service
metadata:
  name: event-service
  namespace: hoppy-prod
spec:
  type: ClusterIP
  ports:
    - port: 4003
      targetPort: 4003
      protocol: TCP
  selector:
    app: event-service
```

### Horizontal Pod Autoscaler (`infra/k8s/hpa/event-service-hpa.yaml`)
```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: event-service-hpa
  namespace: hoppy-prod
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: event-service
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
```

### Ingress with NGINX Controller (`infra/k8s/ingress/ingress.yaml`)
```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: hoppy-ingress
  namespace: hoppy-prod
  annotations:
    kubernetes.io/ingress.class: nginx
    cert-manager.io/cluster-issuer: letsencrypt-prod
    nginx.ingress.kubernetes.io/proxy-body-size: "10m"
    nginx.ingress.kubernetes.io/rate-limit: "100"
spec:
  tls:
    - hosts:
        - api.hoppy.dev
      secretName: hoppy-api-tls
  rules:
    - host: api.hoppy.dev
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: api-gateway
                port:
                  number: 3000
```

---

## 3. GitHub Actions CI/CD Pipeline

### Continuous Integration (`.github/workflows/ci.yml`)
```yaml
name: Continuous Integration

on:
  pull_request:
    branches: [ main ]

jobs:
  test-services:
    name: Test & Lint Services
    runs-on: ubuntu-latest
    strategy:
      matrix:
        service: [ user-service, hobby-service, event-service, notification-service, review-service ]

    steps:
      - name: Checkout Code
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'npm'
          cache-dependency-path: services/${{ matrix.service }}/package-lock.json

      - name: Install Dependencies
        run: |
          cd services/${{ matrix.service }}
          npm ci

      - name: Run Linter
        run: |
          cd services/${{ matrix.service }}
          npm run lint --if-present

      - name: Run Unit Tests
        run: |
          cd services/${{ matrix.service }}
          npm test --if-present

  test-matching-python:
    name: Test Matching Service (Python)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: '3.12'
      - name: Install Python Dependencies & Test
        run: |
          cd services/matching-service
          pip install -r requirements.txt pytest
          pytest tests/
```

### Continuous Deployment (`.github/workflows/cd.yml`)
```yaml
name: Continuous Delivery & Deploy

on:
  push:
    branches: [ main ]

env:
  REGISTRY: ghcr.io
  IMAGE_PREFIX: ghcr.io/${{ github.repository }}

jobs:
  build-and-push:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        service: [ api-gateway, user-service, hobby-service, event-service, matching-service, notification-service, review-service ]
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@v4

      - name: Log in to GitHub Container Registry
        uses: docker/login-action@v3
        with:
          registry: ${{ env.REGISTRY }}
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Build and Push Docker image
        uses: docker/build-push-action@v5
        with:
          context: ./services/${{ matrix.service }}
          push: true
          tags: |
            ${{ env.IMAGE_PREFIX }}-${{ matrix.service }}:${{ github.sha }}
            ${{ env.IMAGE_PREFIX }}-${{ matrix.service }}:latest
```

---

## 4. Architecture Decision Records (ADRs)

### ADR-001: RabbitMQ over Apache Kafka
- **Status**: Accepted
- **Context**: Hoppy requires asynchronous event choreography (`event.created`, `user.registered`). Expected load is $O(10^3)$ to $O(10^5)$ events/day, with flexible routing keys (`*.cancelled`, `event.*`).
- **Decision**: We adopt **RabbitMQ** using topic exchanges.
- **Consequences**:
  - *Pros*: Granular routing with routing keys; native dead-lettering without maintaining offset commit positions; negligible operational overhead compared to Kafka/ZooKeeper/KRaft.
  - *Cons*: Not designed as a permanent event replay log; replay capability must be managed if needed via an outbox pattern.

### ADR-002: Database-per-Service & Eventual Consistency
- **Status**: Accepted
- **Context**: Sharing a single SQL database breaks boundary isolation and allows accidental joins across services.
- **Decision**: User & Event data live in isolated PostgreSQL schemas/instances; Hobbies & Reviews live in MongoDB; Matching uses Redis. When a review is posted, average ratings on Event and Hobby are synchronized via RabbitMQ domain events.
- **Consequences**:
  - *Pros*: Independent schema migrations, decoupled horizontal scaling, zero schema lock contention.
  - *Cons*: Temporary inconsistency window (average rating updates within ~100–300ms after review creation); cross-entity validation requires synchronous internal HTTP checks with circuit breakers.

### ADR-003: Custom Node.js API Gateway vs. Off-The-Shelf Kong
- **Status**: Accepted
- **Context**: We need request ID generation, centralized rate limiting, and JWT validation.
- **Decision**: We build a lightweight **Express.js API Gateway** using `http-proxy-middleware` for local development and learning, while configuring the Kubernetes Ingress controller (NGINX) for edge routing.
- **Consequences**:
  - *Pros*: 100% customizable in TypeScript; zero configuration latency; full control over custom headers (`x-correlation-id`, `x-user-id`).
  - *Cons*: For extreme scale ($>50,000$ RPS), a C/Go-based proxy (Kong/Envoy) provides lower memory overhead and sub-millisecond p99 latency.

---

## 5. Portfolio & System Design Interview Masterclass

When showcasing Hoppy on GitHub, in your resume, or during technical interviews, anchor your explanations on **deliberate engineering trade-offs**:

### 🎯 Key Talking Points
1. **Polyglot Persistence Justification**:
   - *"I chose MongoDB for Hobbies because hobby metadata and tags are semi-structured and heavily queried by dynamic attributes. For Events and RSVPs, I used PostgreSQL because ACID compliance is mandatory to prevent overbooking past `maxAttendees` under concurrent transactions."*
2. **Handling Cascading Failure**:
   - *"When Event Service calls User Service to validate an organizer, I wrapped the call in an `opossum` circuit breaker. If User Service degrades, the circuit trips open, returning a cached user profile or a clean 503 instead of thread exhaustion."*
3. **Poison Pill Isolation**:
   - *"Messages in RabbitMQ that fail processing in the Notification Service are tracked with an `x-retry-count` header. After 3 retries, they are nack'd into a Dead Letter Queue (`hoppy_dlx`), preventing poison pills from blocking the consumer queue."*

### 🎙️ 5-Minute Technical Demo Script
1. **Show the Jaeger Trace**: Trigger a new event creation $\rightarrow$ Pull up Jaeger UI $\rightarrow$ Show the root span originating at API Gateway, passing correlation headers, entering Event Service, and an asynchronous span emitted to RabbitMQ.
2. **Demonstrate Circuit Breaker State Transition**: In terminal: `docker compose stop user-service`. Make an API call $\rightarrow$ observe instant fallback. Open Grafana $\rightarrow$ show `circuit_breaker_state` gauge jumping to `2 (OPEN)`.
3. **Show Polyglot Interop**: Create user with interests `['bouldering', 'rock climbing']` $\rightarrow$ Query the Python Matching Service $\rightarrow$ Inspect calculated TF-IDF cosine similarity vector outputs.

