#!/bin/sh
set -e

echo "[Event-Service] Deploying database migrations..."
npx prisma migrate deploy --schema=./prisma/schema.prisma

echo "[Event-Service] Starting application server..."
exec node dist/index.js
