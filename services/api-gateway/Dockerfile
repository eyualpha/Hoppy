# ==========================================
# STAGE 1: Builder
# ==========================================
FROM node:20-alpine AS builder

WORKDIR /app

# Copy root manifests, base TypeScript config, and workspace package definitions
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json ./shared/package.json
COPY services/api-gateway/package.json ./services/api-gateway/package.json
COPY services/user-service/package.json ./services/user-service/package.json
COPY services/hobby-service/package.json ./services/hobby-service/package.json
COPY services/event-service/package.json ./services/event-service/package.json
COPY services/notification-service/package.json ./services/notification-service/package.json
COPY services/review-service/package.json ./services/review-service/package.json

# Clean install all dependencies
RUN npm ci

# Copy shared library source and compile it
COPY shared/ ./shared/
RUN npm run build --workspace=shared

# Copy api-gateway source code and compile TypeScript
COPY services/api-gateway/tsconfig.json ./services/api-gateway/
COPY services/api-gateway/src ./services/api-gateway/src
RUN npm run build --workspace=services/api-gateway

# Prune dev dependencies for a lean production footprint
RUN npm prune --omit=dev

# ==========================================
# STAGE 2: Production Runner
# ==========================================
FROM node:20-alpine AS runner

WORKDIR /app

# Install dumb-init for robust signal forwarding (SIGTERM/SIGINT) and wget for healthchecks
RUN apk add --no-cache dumb-init wget

# Create dedicated non-root group and user
RUN addgroup -g 1001 -S hoppy && \
    adduser -S hoppy -u 1001 -G hoppy

# Set production environment defaults
ENV NODE_ENV=production
ENV PORT=3000

# Copy production node_modules and built artifacts
COPY --chown=hoppy:hoppy --from=builder /app/node_modules ./node_modules
COPY --chown=hoppy:hoppy --from=builder /app/shared/dist ./shared/dist
COPY --chown=hoppy:hoppy --from=builder /app/shared/package.json ./shared/package.json
COPY --chown=hoppy:hoppy --from=builder /app/services/api-gateway/dist ./services/api-gateway/dist
COPY --chown=hoppy:hoppy --from=builder /app/services/api-gateway/package.json ./services/api-gateway/package.json
COPY --chown=hoppy:hoppy package.json ./

# Run as non-root user
USER hoppy

WORKDIR /app/services/api-gateway

EXPOSE 3000

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/server.js"]

