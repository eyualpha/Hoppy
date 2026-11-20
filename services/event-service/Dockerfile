FROM node:20-alpine AS builder

RUN apk add --no-cache openssl libc6-compat
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json ./shared/
COPY services/event-service/package.json ./services/event-service/
RUN npm ci

COPY shared/ ./shared/
RUN npm run build --workspace=shared

COPY services/event-service/prisma ./services/event-service/prisma
RUN npx prisma generate --schema ./services/event-service/prisma/schema.prisma
COPY services/event-service/tsconfig.json ./services/event-service/
COPY services/event-service/src ./services/event-service/src
RUN npm run build --workspace=services/event-service
RUN npm prune --omit=dev

FROM node:20-alpine AS runner
RUN apk add --no-cache dumb-init wget openssl libc6-compat \
  && addgroup -g 1001 -S hoppy \
  && adduser -S hoppy -u 1001 -G hoppy

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4003
COPY --chown=hoppy:hoppy --from=builder /app/node_modules ./node_modules
COPY --chown=hoppy:hoppy --from=builder /app/shared/dist ./shared/dist
COPY --chown=hoppy:hoppy --from=builder /app/shared/package.json ./shared/package.json
COPY --chown=hoppy:hoppy --from=builder /app/services/event-service/dist ./services/event-service/dist
COPY --chown=hoppy:hoppy --from=builder /app/services/event-service/package.json ./services/event-service/package.json
COPY --chown=hoppy:hoppy --from=builder /app/services/event-service/prisma ./services/event-service/prisma
COPY --chown=hoppy:hoppy package.json ./

USER hoppy
WORKDIR /app/services/event-service
EXPOSE 4003
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/index.js"]
