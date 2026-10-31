#!/bin/sh
set -e

echo "[User-Service] Deploying database migrations..."
npx prisma migrate deploy --schema=./prisma/schema.prisma

echo "[User-Service] Starting application server..."
exec node dist/server.js

