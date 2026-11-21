# ==========================================
# STAGE 1: Builder
# ==========================================
FROM node:20-alpine AS builder

# Install OpenSSL and libc compatibility for Prisma engine compilation on Alpine
RUN apk add --no-cache openssl libc6-compat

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

# Copy event-service prisma schema & generate Prisma client
COPY services/event-service/prisma ./services/event-service/prisma
RUN npx prisma generate --schema ./services/event-service/prisma/schema.prisma

# Copy event-service source code and compile TypeScript
COPY services/event-service/tsconfig.json ./services/event-service/
COPY services/event-service/src ./services/event-service/src
RUN npm run build --workspace=services/event-service

# Prune dev dependencies for a lean production footprint
RUN npm prune --omit=dev

# ==========================================
# STAGE 2: Production Runner
# ==========================================
FROM node:20-alpine AS runner

WORKDIR /app

# Install dumb-init, wget, OpenSSL, and libc6-compat for Prisma runtime engine on Alpine
RUN apk add --no-cache dumb-init wget openssl libc6-compat \
  && addgroup -g 1001 -S hoppy \
  && adduser -S hoppy -u 1001 -G hoppy

# Set production environment defaults
ENV NODE_ENV=production
ENV PORT=4003

# Copy production node_modules and built artifacts
COPY --chown=hoppy:hoppy --from=builder /app/node_modules ./node_modules
COPY --chown=hoppy:hoppy --from=builder /app/shared/dist ./shared/dist
COPY --chown=hoppy:hoppy --from=builder /app/shared/package.json ./shared/package.json
COPY --chown=hoppy:hoppy --from=builder /app/services/event-service/dist ./services/event-service/dist
COPY --chown=hoppy:hoppy --from=builder /app/services/event-service/package.json ./services/event-service/package.json
COPY --chown=hoppy:hoppy --from=builder /app/services/event-service/prisma ./services/event-service/prisma
COPY --chown=hoppy:hoppy package.json ./

# Copy entrypoint script
COPY --chown=hoppy:hoppy services/event-service/docker-entrypoint.sh /app/docker-entrypoint.sh
RUN chmod +x /app/docker-entrypoint.sh

# Run as non-root user
USER hoppy

WORKDIR /app/services/event-service

EXPOSE 4003

ENTRYPOINT ["dumb-init", "--", "/app/docker-entrypoint.sh"]
