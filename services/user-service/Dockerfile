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

# Copy user-service prisma schema & generate Prisma client
COPY services/user-service/prisma ./services/user-service/prisma
RUN npx prisma generate --schema ./services/user-service/prisma/schema.prisma

# Copy user-service source code and compile TypeScript
COPY services/user-service/tsconfig.json ./services/user-service/
COPY services/user-service/src ./services/user-service/src
RUN npm run build --workspace=services/user-service

# Prune dev dependencies for a lean production footprint and regenerate Prisma client for production
RUN npm prune --omit=dev && npx prisma generate --schema ./services/user-service/prisma/schema.prisma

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
ENV PORT=4001

# Copy production node_modules and built artifacts
COPY --chown=hoppy:hoppy --from=builder /app/node_modules ./node_modules
COPY --chown=hoppy:hoppy --from=builder /app/shared/dist ./shared/dist
COPY --chown=hoppy:hoppy --from=builder /app/shared/package.json ./shared/package.json
COPY --chown=hoppy:hoppy --from=builder /app/services/user-service/dist ./services/user-service/dist
COPY --chown=hoppy:hoppy --from=builder /app/services/user-service/package.json ./services/user-service/package.json
COPY --chown=hoppy:hoppy --from=builder /app/services/user-service/prisma ./services/user-service/prisma
COPY --chown=hoppy:hoppy package.json ./

# Copy entrypoint script
COPY --chown=hoppy:hoppy services/user-service/docker-entrypoint.sh /app/docker-entrypoint.sh
RUN chmod +x /app/docker-entrypoint.sh

# Run as non-root user
USER hoppy

WORKDIR /app/services/user-service

EXPOSE 4001

ENTRYPOINT ["dumb-init", "--", "/app/docker-entrypoint.sh"]
