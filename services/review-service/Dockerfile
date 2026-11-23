FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json ./shared/package.json
COPY services/api-gateway/package.json ./services/api-gateway/package.json
COPY services/user-service/package.json ./services/user-service/package.json
COPY services/hobby-service/package.json ./services/hobby-service/package.json
COPY services/event-service/package.json ./services/event-service/package.json
COPY services/notification-service/package.json ./services/notification-service/package.json
COPY services/review-service/package.json ./services/review-service/package.json
RUN npm ci

COPY shared/src ./shared/src
COPY shared/tsconfig.json ./shared/tsconfig.json
RUN npm run build --workspace=shared

COPY services/review-service/tsconfig.json ./services/review-service/tsconfig.json
COPY services/review-service/src ./services/review-service/src
RUN npm run build --workspace=services/review-service
RUN npm prune --omit=dev

FROM node:20-alpine AS runner

WORKDIR /app
RUN apk add --no-cache dumb-init wget \
  && addgroup -g 1001 -S hoppy \
  && adduser -S hoppy -u 1001 -G hoppy

ENV NODE_ENV=production
ENV PORT=4006

COPY --chown=hoppy:hoppy --from=builder /app/node_modules ./node_modules
COPY --chown=hoppy:hoppy --from=builder /app/shared/dist ./shared/dist
COPY --chown=hoppy:hoppy --from=builder /app/shared/package.json ./shared/package.json
COPY --chown=hoppy:hoppy --from=builder /app/services/review-service/dist ./services/review-service/dist
COPY --chown=hoppy:hoppy --from=builder /app/services/review-service/package.json ./services/review-service/package.json
COPY --chown=hoppy:hoppy package.json ./

USER hoppy
WORKDIR /app/services/review-service
EXPOSE 4006

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/index.js"]
