# Phase 1 — Foundation (Weeks 1–2)

## Table of Contents

- [Overview](#overview)
- [Objectives & Learning Goals](#objectives--learning-goals)
- [1. Monorepo Initialization](#1-monorepo-initialization)
- [2. Docker Compose Setup](#2-docker-compose-setup)
- [3. User Service](#3-user-service)
- [4. API Gateway](#4-api-gateway)
- [5. Integration Tests](#5-integration-tests)
- [6. Swagger / OpenAPI Documentation](#6-swagger--openapi-documentation)
- [7. GitHub Repository Setup & CI](#7-github-repository-setup--ci)
- [Verification Checklist](#verification-checklist)
- [Common Pitfalls & Troubleshooting](#common-pitfalls--troubleshooting)

---

## Overview

Phase 1 establishes the foundational infrastructure for the Hoppy platform — an Event & Hobby Discovery microservice system. By the end of this phase you will have:

- A monorepo with shared tooling configurations
- A full Docker Compose environment (PostgreSQL, MongoDB, Redis, RabbitMQ)
- A working **User Service** with registration, login, JWT auth, and profile management
- A custom **API Gateway** with proxy routing, rate limiting, and JWT validation
- Integration tests covering the register → login → profile flow
- Swagger/OpenAPI documentation served from the User Service
- GitHub Actions CI running lint and tests on every pull request

```mermaid
graph LR
    Client["Client"] --> GW["API Gateway :3000"]
    GW -->|"/api/users/*"| US["User Service :3001"]
    US --> PG["PostgreSQL :5432"]
    US --> RMQ["RabbitMQ :5672"]
    GW --> Redis["Redis :6379"]
```

---

## Objectives & Learning Goals

| #   | Objective                             | Skills Practiced                         |
| --- | ------------------------------------- | ---------------------------------------- |
| 1   | Set up a scalable monorepo structure  | Project architecture, shared configs     |
| 2   | Containerize all infrastructure       | Docker, Docker Compose, health checks    |
| 3   | Build a production-grade User Service | Express, Prisma, Zod, JWT, bcrypt        |
| 4   | Build a custom API Gateway            | http-proxy-middleware, rate limiting     |
| 5   | Write integration tests               | Jest, Supertest, test containers         |
| 6   | Document APIs with OpenAPI            | swagger-jsdoc, swagger-ui-express        |
| 7   | Set up CI/CD pipeline                 | GitHub Actions, linting, automated tests |

---

## 1. Monorepo Initialization

### 1.1 Final Project Tree (Phase 1)

```
Hoppy/
├── .github/
│   └── workflows/
│       └── ci.yml
├── services/
│   ├── user-service/
│   │   ├── src/
│   │   │   ├── controllers/
│   │   │   │   └── user.controller.ts
│   │   │   ├── services/
│   │   │   │   └── user.service.ts
│   │   │   ├── repositories/
│   │   │   │   └── user.repository.ts
│   │   │   ├── models/
│   │   │   │   └── user.model.ts
│   │   │   ├── middleware/
│   │   │   │   ├── auth.middleware.ts
│   │   │   │   ├── error.middleware.ts
│   │   │   │   └── logging.middleware.ts
│   │   │   ├── routes/
│   │   │   │   └── user.routes.ts
│   │   │   ├── events/
│   │   │   │   └── user.events.ts
│   │   │   ├── validators/
│   │   │   │   └── user.validator.ts
│   │   │   ├── config/
│   │   │   │   ├── index.ts
│   │   │   │   ├── logger.ts
│   │   │   │   └── swagger.ts
│   │   │   ├── utils/
│   │   │   │   └── jwt.utils.ts
│   │   │   ├── app.ts
│   │   │   └── server.ts
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── migrations/
│   │   ├── tests/
│   │   │   ├── integration/
│   │   │   │   └── user.integration.test.ts
│   │   │   └── jest.config.ts
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── .env.example
│   └── api-gateway/
│       ├── src/
│       │   ├── middleware/
│       │   │   ├── auth.middleware.ts
│       │   │   ├── rate-limit.middleware.ts
│       │   │   ├── request-id.middleware.ts
│       │   │   ├── error.middleware.ts
│       │   │   └── logging.middleware.ts
│       │   ├── config/
│       │   │   ├── index.ts
│       │   │   ├── proxy.config.ts
│       │   │   └── logger.ts
│       │   ├── app.ts
│       │   └── server.ts
│       ├── Dockerfile
│       ├── package.json
│       ├── tsconfig.json
│       └── .env.example
├── docker-compose.yml
├── .env.example
├── .gitignore
├── .eslintrc.json
├── .prettierrc
├── tsconfig.base.json
├── package.json
└── README.md
```

### 1.2 Root `package.json`

```jsonc
// Hoppy/package.json
{
  "name": "hoppy",
  "version": "1.0.0",
  "private": true,
  "description": "Hoppy — Event & Hobby Discovery Platform",
  "scripts": {
    "lint": "eslint 'services/**/*.ts' --max-warnings 0",
    "lint:fix": "eslint 'services/**/*.ts' --fix",
    "format": "prettier --write 'services/**/*.{ts,json}'",
    "format:check": "prettier --check 'services/**/*.{ts,json}'",
    "docker:up": "docker compose up -d",
    "docker:down": "docker compose down",
    "docker:logs": "docker compose logs -f",
    "docker:build": "docker compose build",
    "user-service:dev": "cd services/user-service && npm run dev",
    "api-gateway:dev": "cd services/api-gateway && npm run dev",
    "test": "cd services/user-service && npm test",
  },
  "devDependencies": {
    "@typescript-eslint/eslint-plugin": "^7.18.0",
    "@typescript-eslint/parser": "^7.18.0",
    "eslint": "^8.57.0",
    "eslint-config-prettier": "^9.1.0",
    "eslint-plugin-import": "^2.29.1",
    "prettier": "^3.3.3",
    "typescript": "^5.5.4",
  },
}
```

### 1.3 Root `tsconfig.base.json`

```jsonc
// Hoppy/tsconfig.base.json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "commonjs",
    "lib": ["ES2022"],
    "moduleResolution": "node",
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
  },
}
```

### 1.4 `.eslintrc.json`

```json
{
  "root": true,
  "parser": "@typescript-eslint/parser",
  "parserOptions": {
    "ecmaVersion": 2022,
    "sourceType": "module"
  },
  "plugins": ["@typescript-eslint", "import"],
  "extends": [
    "eslint:recommended",
    "plugin:@typescript-eslint/recommended",
    "plugin:import/typescript",
    "prettier"
  ],
  "rules": {
    "@typescript-eslint/no-unused-vars": ["error", { "argsIgnorePattern": "^_" }],
    "@typescript-eslint/explicit-function-return-type": "off",
    "@typescript-eslint/no-explicit-any": "warn",
    "import/order": [
      "error",
      {
        "groups": ["builtin", "external", "internal", "parent", "sibling", "index"],
        "newlines-between": "always",
        "alphabetize": { "order": "asc" }
      }
    ],
    "no-console": "warn"
  },
  "ignorePatterns": ["dist", "node_modules", "*.js"]
}
```

### 1.5 `.prettierrc`

```json
{
  "semi": true,
  "trailingComma": "all",
  "singleQuote": true,
  "printWidth": 100,
  "tabWidth": 2,
  "endOfLine": "lf",
  "arrowParens": "always"
}
```

### 1.6 Root `.env.example`

```bash
# ============================================
# Hoppy — Root Environment Variables
# Copy this file to .env and fill in values
# ============================================

# ---- PostgreSQL ----
POSTGRES_USER=hoppy_user
POSTGRES_PASSWORD=hoppy_secret_password
POSTGRES_DB=hoppy_users
POSTGRES_PORT=5432

# ---- MongoDB ----
MONGO_INITDB_ROOT_USERNAME=hoppy_mongo
MONGO_INITDB_ROOT_PASSWORD=hoppy_mongo_secret
MONGO_PORT=27017

# ---- Redis ----
REDIS_PASSWORD=hoppy_redis_secret
REDIS_PORT=6379

# ---- RabbitMQ ----
RABBITMQ_DEFAULT_USER=hoppy_rabbit
RABBITMQ_DEFAULT_PASS=hoppy_rabbit_secret
RABBITMQ_PORT=5672
RABBITMQ_MANAGEMENT_PORT=15672

# ---- JWT ----
JWT_ACCESS_SECRET=your-super-secret-access-key-change-in-production
JWT_REFRESH_SECRET=your-super-secret-refresh-key-change-in-production
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d

# ---- Services ----
USER_SERVICE_PORT=3001
API_GATEWAY_PORT=3000

# ---- Node ----
NODE_ENV=development
```

### 1.7 `.gitignore`

```gitignore
# Dependencies
node_modules/

# Build output
dist/

# Environment variables
.env
.env.local
.env.*.local

# IDE
.idea/
.vscode/
*.swp
*.swo

# OS
.DS_Store
Thumbs.db

# Logs
logs/
*.log
npm-debug.log*

# Docker volumes (local data)
docker-data/

# Coverage
coverage/

# Prisma
services/user-service/prisma/migrations/**/migration_lock.toml

# Generated
*.tsbuildinfo
```

### 1.8 Installation Steps

```bash
# 1. Initialize the monorepo root
cd Hoppy
npm install

# 2. Install User Service dependencies
cd services/user-service
npm install

# 3. Install API Gateway dependencies
cd ../api-gateway
npm install

# 4. Return to root
cd ../..
```

---

## 2. Docker Compose Setup

### 2.1 `docker-compose.yml`

```yaml
# Hoppy/docker-compose.yml
version: '3.9'

services:
  # ──────────────────────────────────────────
  # PostgreSQL — User Service database
  # ──────────────────────────────────────────
  postgres:
    image: postgres:16-alpine
    container_name: hoppy-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-hoppy_user}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-hoppy_secret_password}
      POSTGRES_DB: ${POSTGRES_DB:-hoppy_users}
    ports:
      - '${POSTGRES_PORT:-5432}:5432'
    volumes:
      - postgres_data:/var/lib/postgresql/data
    networks:
      - hoppy-network
    healthcheck:
      test:
        ['CMD-SHELL', 'pg_isready -U ${POSTGRES_USER:-hoppy_user} -d ${POSTGRES_DB:-hoppy_users}']
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 30s

  # ──────────────────────────────────────────
  # MongoDB — Event / Hobby Service database
  # ──────────────────────────────────────────
  mongodb:
    image: mongo:7.0
    container_name: hoppy-mongodb
    restart: unless-stopped
    environment:
      MONGO_INITDB_ROOT_USERNAME: ${MONGO_INITDB_ROOT_USERNAME:-hoppy_mongo}
      MONGO_INITDB_ROOT_PASSWORD: ${MONGO_INITDB_ROOT_PASSWORD:-hoppy_mongo_secret}
    ports:
      - '${MONGO_PORT:-27017}:27017'
    volumes:
      - mongodb_data:/data/db
    networks:
      - hoppy-network
    healthcheck:
      test: ['CMD', 'mongosh', '--eval', "db.adminCommand('ping')"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 30s

  # ──────────────────────────────────────────
  # Redis — Caching & session store
  # ──────────────────────────────────────────
  redis:
    image: redis:7-alpine
    container_name: hoppy-redis
    restart: unless-stopped
    command: redis-server --requirepass ${REDIS_PASSWORD:-hoppy_redis_secret} --appendonly yes
    ports:
      - '${REDIS_PORT:-6379}:6379'
    volumes:
      - redis_data:/data
    networks:
      - hoppy-network
    healthcheck:
      test: ['CMD', 'redis-cli', '-a', '${REDIS_PASSWORD:-hoppy_redis_secret}', 'ping']
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 10s

  # ──────────────────────────────────────────
  # RabbitMQ — Message broker
  # ──────────────────────────────────────────
  rabbitmq:
    image: rabbitmq:3.13-management-alpine
    container_name: hoppy-rabbitmq
    restart: unless-stopped
    environment:
      RABBITMQ_DEFAULT_USER: ${RABBITMQ_DEFAULT_USER:-hoppy_rabbit}
      RABBITMQ_DEFAULT_PASS: ${RABBITMQ_DEFAULT_PASS:-hoppy_rabbit_secret}
    ports:
      - '${RABBITMQ_PORT:-5672}:5672'
      - '${RABBITMQ_MANAGEMENT_PORT:-15672}:15672'
    volumes:
      - rabbitmq_data:/var/lib/rabbitmq
    networks:
      - hoppy-network
    healthcheck:
      test: ['CMD', 'rabbitmq-diagnostics', '-q', 'check_running']
      interval: 15s
      timeout: 10s
      retries: 5
      start_period: 30s

  # ──────────────────────────────────────────
  # User Service
  # ──────────────────────────────────────────
  user-service:
    build:
      context: ./services/user-service
      dockerfile: Dockerfile
    container_name: hoppy-user-service
    restart: unless-stopped
    environment:
      NODE_ENV: ${NODE_ENV:-development}
      PORT: 3001
      DATABASE_URL: postgresql://${POSTGRES_USER:-hoppy_user}:${POSTGRES_PASSWORD:-hoppy_secret_password}@postgres:5432/${POSTGRES_DB:-hoppy_users}?schema=public
      JWT_ACCESS_SECRET: ${JWT_ACCESS_SECRET:-your-super-secret-access-key-change-in-production}
      JWT_REFRESH_SECRET: ${JWT_REFRESH_SECRET:-your-super-secret-refresh-key-change-in-production}
      JWT_ACCESS_EXPIRY: ${JWT_ACCESS_EXPIRY:-15m}
      JWT_REFRESH_EXPIRY: ${JWT_REFRESH_EXPIRY:-7d}
      RABBITMQ_URL: amqp://${RABBITMQ_DEFAULT_USER:-hoppy_rabbit}:${RABBITMQ_DEFAULT_PASS:-hoppy_rabbit_secret}@rabbitmq:5672
    ports:
      - '${USER_SERVICE_PORT:-3001}:3001'
    networks:
      - hoppy-network
    depends_on:
      postgres:
        condition: service_healthy
      rabbitmq:
        condition: service_healthy

  # ──────────────────────────────────────────
  # API Gateway
  # ──────────────────────────────────────────
  api-gateway:
    build:
      context: ./services/api-gateway
      dockerfile: Dockerfile
    container_name: hoppy-api-gateway
    restart: unless-stopped
    environment:
      NODE_ENV: ${NODE_ENV:-development}
      PORT: 3000
      JWT_ACCESS_SECRET: ${JWT_ACCESS_SECRET:-your-super-secret-access-key-change-in-production}
      USER_SERVICE_URL: http://user-service:3001
      REDIS_URL: redis://:${REDIS_PASSWORD:-hoppy_redis_secret}@redis:6379
    ports:
      - '${API_GATEWAY_PORT:-3000}:3000'
    networks:
      - hoppy-network
    depends_on:
      - user-service
      - redis

volumes:
  postgres_data:
    driver: local
  mongodb_data:
    driver: local
  redis_data:
    driver: local
  rabbitmq_data:
    driver: local

networks:
  hoppy-network:
    driver: bridge
    name: hoppy-network
```

### 2.2 Verify Infrastructure

```bash
# Start all infrastructure
docker compose up -d

# Verify all containers are healthy
docker compose ps

# Expected output: all services showing "healthy" or "running"

# Test individual connections
docker exec hoppy-postgres pg_isready -U hoppy_user
docker exec hoppy-redis redis-cli -a hoppy_redis_secret ping
docker exec hoppy-rabbitmq rabbitmq-diagnostics -q check_running

# View RabbitMQ management console
# Open http://localhost:15672 — login: hoppy_rabbit / hoppy_rabbit_secret
```

---

## 3. User Service

### 3.1 `package.json`

```jsonc
// services/user-service/package.json
{
  "name": "@hoppy/user-service",
  "version": "1.0.0",
  "private": true,
  "description": "Hoppy User Service — authentication & profile management",
  "main": "dist/server.js",
  "scripts": {
    "build": "tsc",
    "dev": "ts-node-dev --respawn --transpile-only --exit-child src/server.ts",
    "start": "node dist/server.js",
    "prisma:generate": "prisma generate",
    "prisma:migrate": "prisma migrate dev",
    "prisma:migrate:prod": "prisma migrate deploy",
    "prisma:studio": "prisma studio",
    "prisma:seed": "ts-node prisma/seed.ts",
    "test": "jest --config tests/jest.config.ts --runInBand --forceExit",
    "test:watch": "jest --config tests/jest.config.ts --watch",
    "test:coverage": "jest --config tests/jest.config.ts --coverage --runInBand --forceExit",
  },
  "dependencies": {
    "@prisma/client": "^5.19.1",
    "amqplib": "^0.10.4",
    "bcrypt": "^5.1.1",
    "cors": "^2.8.5",
    "dotenv": "^16.4.5",
    "express": "^4.19.2",
    "helmet": "^7.1.0",
    "jsonwebtoken": "^9.0.2",
    "morgan": "^1.10.0",
    "swagger-jsdoc": "^6.2.8",
    "swagger-ui-express": "^5.0.1",
    "winston": "^3.14.2",
    "zod": "^3.23.8",
  },
  "devDependencies": {
    "@types/amqplib": "^0.10.5",
    "@types/bcrypt": "^5.0.2",
    "@types/cors": "^2.8.17",
    "@types/express": "^4.17.21",
    "@types/jest": "^29.5.12",
    "@types/jsonwebtoken": "^9.0.6",
    "@types/morgan": "^1.9.9",
    "@types/node": "^22.5.0",
    "@types/supertest": "^6.0.2",
    "@types/swagger-jsdoc": "^6.0.4",
    "@types/swagger-ui-express": "^4.1.6",
    "jest": "^29.7.0",
    "prisma": "^5.19.1",
    "supertest": "^7.0.0",
    "ts-jest": "^29.2.5",
    "ts-node": "^10.9.2",
    "ts-node-dev": "^2.0.0",
    "typescript": "^5.5.4",
  },
}
```

### 3.2 `tsconfig.json`

```jsonc
// services/user-service/tsconfig.json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src",
    "baseUrl": ".",
    "paths": {
      "@/*": ["src/*"],
    },
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "tests"],
}
```

### 3.3 `.env.example` (User Service)

```bash
# services/user-service/.env.example
NODE_ENV=development
PORT=3001

# Database
DATABASE_URL=postgresql://hoppy_user:hoppy_secret_password@localhost:5432/hoppy_users?schema=public

# JWT
JWT_ACCESS_SECRET=your-super-secret-access-key-change-in-production
JWT_REFRESH_SECRET=your-super-secret-refresh-key-change-in-production
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d

# RabbitMQ
RABBITMQ_URL=amqp://hoppy_rabbit:hoppy_rabbit_secret@localhost:5672
```

### 3.4 Prisma Schema

```prisma
// services/user-service/prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id        String   @id @default(uuid()) @db.Uuid
  email     String   @unique @db.VarChar(255)
  password  String   @db.VarChar(255)
  username  String   @unique @db.VarChar(50)
  firstName String   @map("first_name") @db.VarChar(100)
  lastName  String   @map("last_name") @db.VarChar(100)
  bio       String?  @db.Text
  avatar    String?  @db.VarChar(500)
  interests String[] @default([])
  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  @@map("users")
}
```

> [!IMPORTANT]
> After creating the schema, run `npx prisma migrate dev --name init` to create the initial migration and generate the Prisma client.

### 3.5 Configuration

#### `src/config/index.ts`

```typescript
// services/user-service/src/config/index.ts
import dotenv from 'dotenv';

dotenv.config();

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3001', 10),

  database: {
    url: process.env.DATABASE_URL!,
  },

  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'default-access-secret',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'default-refresh-secret',
    accessExpiry: process.env.JWT_ACCESS_EXPIRY || '15m',
    refreshExpiry: process.env.JWT_REFRESH_EXPIRY || '7d',
  },

  rabbitmq: {
    url: process.env.RABBITMQ_URL || 'amqp://localhost:5672',
  },
} as const;
```

#### `src/config/logger.ts`

```typescript
// services/user-service/src/config/logger.ts
import winston from 'winston';

import { config } from './index';

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  config.env === 'development'
    ? winston.format.combine(winston.format.colorize(), winston.format.simple())
    : winston.format.json(),
);

export const logger = winston.createLogger({
  level: config.env === 'development' ? 'debug' : 'info',
  format: logFormat,
  defaultMeta: { service: 'user-service' },
  transports: [
    new winston.transports.Console(),
    ...(config.env === 'production'
      ? [
          new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
          new winston.transports.File({ filename: 'logs/combined.log' }),
        ]
      : []),
  ],
});
```

### 3.6 Validators (Zod)

```typescript
// services/user-service/src/validators/user.validator.ts
import { z } from 'zod';

export const registerSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .email('Invalid email format')
    .max(255, 'Email must be less than 255 characters')
    .transform((val) => val.toLowerCase().trim()),
  password: z
    .string({ required_error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be less than 128 characters')
    .regex(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/,
      'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character',
    ),
  username: z
    .string({ required_error: 'Username is required' })
    .min(3, 'Username must be at least 3 characters')
    .max(50, 'Username must be less than 50 characters')
    .regex(
      /^[a-zA-Z0-9_-]+$/,
      'Username can only contain letters, numbers, underscores, and hyphens',
    ),
  firstName: z
    .string({ required_error: 'First name is required' })
    .min(1, 'First name is required')
    .max(100, 'First name must be less than 100 characters')
    .trim(),
  lastName: z
    .string({ required_error: 'Last name is required' })
    .min(1, 'Last name is required')
    .max(100, 'Last name must be less than 100 characters')
    .trim(),
  bio: z.string().max(1000, 'Bio must be less than 1000 characters').optional(),
  avatar: z.string().url('Invalid avatar URL').max(500).optional(),
  interests: z.array(z.string().max(50)).max(20, 'Maximum 20 interests allowed').optional(),
});

export const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .email('Invalid email format')
    .transform((val) => val.toLowerCase().trim()),
  password: z.string({ required_error: 'Password is required' }).min(1, 'Password is required'),
});

export const updateProfileSchema = z.object({
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(50, 'Username must be less than 50 characters')
    .regex(
      /^[a-zA-Z0-9_-]+$/,
      'Username can only contain letters, numbers, underscores, and hyphens',
    )
    .optional(),
  firstName: z.string().min(1).max(100).trim().optional(),
  lastName: z.string().min(1).max(100).trim().optional(),
  bio: z.string().max(1000).optional().nullable(),
  avatar: z.string().url('Invalid avatar URL').max(500).optional().nullable(),
  interests: z.array(z.string().max(50)).max(20).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
```

### 3.7 User Model (type definitions)

```typescript
// services/user-service/src/models/user.model.ts
import { User } from '@prisma/client';

/** A user object without the password hash — safe for API responses */
export type SafeUser = Omit<User, 'password'>;

/** Shape of the token payload embedded in JWTs */
export interface TokenPayload {
  userId: string;
  email: string;
}

/** The response returned on successful authentication */
export interface AuthResponse {
  user: SafeUser;
  accessToken: string;
  refreshToken: string;
}
```

### 3.8 JWT Utilities

```typescript
// services/user-service/src/utils/jwt.utils.ts
import jwt, { JwtPayload, SignOptions } from 'jsonwebtoken';

import { config } from '../config';
import { TokenPayload } from '../models/user.model';

export function generateAccessToken(payload: TokenPayload): string {
  const options: SignOptions = {
    expiresIn: config.jwt.accessExpiry as string,
    issuer: 'hoppy-user-service',
    subject: payload.userId,
  };
  return jwt.sign(payload, config.jwt.accessSecret, options);
}

export function generateRefreshToken(payload: TokenPayload): string {
  const options: SignOptions = {
    expiresIn: config.jwt.refreshExpiry as string,
    issuer: 'hoppy-user-service',
    subject: payload.userId,
  };
  return jwt.sign(payload, config.jwt.refreshSecret, options);
}

export function verifyAccessToken(token: string): TokenPayload & JwtPayload {
  return jwt.verify(token, config.jwt.accessSecret) as TokenPayload & JwtPayload;
}

export function verifyRefreshToken(token: string): TokenPayload & JwtPayload {
  return jwt.verify(token, config.jwt.refreshSecret) as TokenPayload & JwtPayload;
}
```

### 3.9 Repository Layer

```typescript
// services/user-service/src/repositories/user.repository.ts
import { PrismaClient, User } from '@prisma/client';

import { RegisterInput, UpdateProfileInput } from '../validators/user.validator';

const prisma = new PrismaClient();

export class UserRepository {
  async findById(id: string): Promise<User | null> {
    return prisma.user.findUnique({ where: { id } });
  }

  async findByEmail(email: string): Promise<User | null> {
    return prisma.user.findUnique({ where: { email } });
  }

  async findByUsername(username: string): Promise<User | null> {
    return prisma.user.findUnique({ where: { username } });
  }

  async create(data: RegisterInput & { password: string }): Promise<User> {
    return prisma.user.create({
      data: {
        email: data.email,
        password: data.password,
        username: data.username,
        firstName: data.firstName,
        lastName: data.lastName,
        bio: data.bio ?? null,
        avatar: data.avatar ?? null,
        interests: data.interests ?? [],
      },
    });
  }

  async update(id: string, data: UpdateProfileInput): Promise<User> {
    return prisma.user.update({
      where: { id },
      data,
    });
  }

  async delete(id: string): Promise<User> {
    return prisma.user.delete({ where: { id } });
  }
}
```

### 3.10 Service Layer

```typescript
// services/user-service/src/services/user.service.ts
import bcrypt from 'bcrypt';

import { logger } from '../config/logger';
import { AuthResponse, SafeUser } from '../models/user.model';
import { UserRepository } from '../repositories/user.repository';
import { generateAccessToken, generateRefreshToken } from '../utils/jwt.utils';
import { LoginInput, RegisterInput, UpdateProfileInput } from '../validators/user.validator';

const SALT_ROUNDS = 12;

export class UserService {
  private userRepository: UserRepository;

  constructor() {
    this.userRepository = new UserRepository();
  }

  async register(input: RegisterInput): Promise<AuthResponse> {
    // Check for existing email
    const existingEmail = await this.userRepository.findByEmail(input.email);
    if (existingEmail) {
      throw new AppError('Email already registered', 409);
    }

    // Check for existing username
    const existingUsername = await this.userRepository.findByUsername(input.username);
    if (existingUsername) {
      throw new AppError('Username already taken', 409);
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(input.password, SALT_ROUNDS);

    // Create user
    const user = await this.userRepository.create({
      ...input,
      password: hashedPassword,
    });

    logger.info(`User registered: ${user.id} (${user.email})`);

    // Generate tokens
    const tokenPayload = { userId: user.id, email: user.email };
    const accessToken = generateAccessToken(tokenPayload);
    const refreshToken = generateRefreshToken(tokenPayload);

    return {
      user: this.stripPassword(user),
      accessToken,
      refreshToken,
    };
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    // Find user
    const user = await this.userRepository.findByEmail(input.email);
    if (!user) {
      throw new AppError('Invalid email or password', 401);
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(input.password, user.password);
    if (!isPasswordValid) {
      throw new AppError('Invalid email or password', 401);
    }

    logger.info(`User logged in: ${user.id} (${user.email})`);

    // Generate tokens
    const tokenPayload = { userId: user.id, email: user.email };
    const accessToken = generateAccessToken(tokenPayload);
    const refreshToken = generateRefreshToken(tokenPayload);

    return {
      user: this.stripPassword(user),
      accessToken,
      refreshToken,
    };
  }

  async getProfile(userId: string): Promise<SafeUser> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new AppError('User not found', 404);
    }
    return this.stripPassword(user);
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<SafeUser> {
    // If updating username, check uniqueness
    if (input.username) {
      const existing = await this.userRepository.findByUsername(input.username);
      if (existing && existing.id !== userId) {
        throw new AppError('Username already taken', 409);
      }
    }

    const user = await this.userRepository.update(userId, input);
    logger.info(`User profile updated: ${user.id}`);
    return this.stripPassword(user);
  }

  private stripPassword(user: { password: string; [key: string]: unknown }): SafeUser {
    const { password: _, ...safeUser } = user;
    return safeUser as SafeUser;
  }
}

/**
 * Custom application error with HTTP status code.
 * Used by the error middleware to send proper responses.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;

  constructor(message: string, statusCode: number, isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}
```

### 3.11 Controller Layer

```typescript
// services/user-service/src/controllers/user.controller.ts
import { NextFunction, Request, Response } from 'express';

import { AppError, UserService } from '../services/user.service';
import { loginSchema, registerSchema, updateProfileSchema } from '../validators/user.validator';

const userService = new UserService();

export class UserController {
  /**
   * POST /api/users/register
   */
  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        const errors = parsed.error.flatten().fieldErrors;
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors,
        });
        return;
      }

      const result = await userService.register(parsed.data);
      res.status(201).json({
        success: true,
        message: 'User registered successfully',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/users/login
   */
  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        const errors = parsed.error.flatten().fieldErrors;
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors,
        });
        return;
      }

      const result = await userService.login(parsed.data);
      res.status(200).json({
        success: true,
        message: 'Login successful',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/users/profile
   */
  async getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        throw new AppError('User ID not found in request', 401);
      }

      const user = await userService.getProfile(userId);
      res.status(200).json({
        success: true,
        data: { user },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * PATCH /api/users/profile
   */
  async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        throw new AppError('User ID not found in request', 401);
      }

      const parsed = updateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        const errors = parsed.error.flatten().fieldErrors;
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors,
        });
        return;
      }

      const user = await userService.updateProfile(userId, parsed.data);
      res.status(200).json({
        success: true,
        message: 'Profile updated successfully',
        data: { user },
      });
    } catch (error) {
      next(error);
    }
  }
}
```

### 3.12 Middleware

#### Auth Middleware

```typescript
// services/user-service/src/middleware/auth.middleware.ts
import { NextFunction, Request, Response } from 'express';

import { logger } from '../config/logger';
import { TokenPayload } from '../models/user.model';
import { verifyAccessToken } from '../utils/jwt.utils';

// Extend the Express Request interface to include the user property
declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        message: 'Access token is required',
      });
      return;
    }

    const token = authHeader.split(' ')[1];
    const decoded = verifyAccessToken(token);

    // Attach the decoded payload to the request object
    req.user = {
      userId: decoded.userId,
      email: decoded.email,
    };

    next();
  } catch (error) {
    logger.warn('JWT verification failed', { error: (error as Error).message });
    res.status(401).json({
      success: false,
      message: 'Invalid or expired access token',
    });
  }
}
```

#### Error Handling Middleware

```typescript
// services/user-service/src/middleware/error.middleware.ts
import { NextFunction, Request, Response } from 'express';

import { logger } from '../config/logger';
import { AppError } from '../services/user.service';

export function errorMiddleware(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  // Handle known application errors
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
    return;
  }

  // Handle Prisma known request errors (e.g., unique constraint violation)
  if (err.constructor.name === 'PrismaClientKnownRequestError') {
    const prismaError = err as Error & { code: string; meta?: Record<string, unknown> };
    if (prismaError.code === 'P2002') {
      res.status(409).json({
        success: false,
        message: 'A record with this value already exists',
        field: prismaError.meta?.target,
      });
      return;
    }
  }

  // Unexpected errors
  logger.error('Unhandled error', {
    message: err.message,
    stack: err.stack,
    name: err.name,
  });

  res.status(500).json({
    success: false,
    message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
}
```

#### Request Logging Middleware

```typescript
// services/user-service/src/middleware/logging.middleware.ts
import { NextFunction, Request, Response } from 'express';

import { logger } from '../config/logger';

export function requestLoggingMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();

  // Log when the response finishes
  res.on('finish', () => {
    const duration = Date.now() - start;
    const logData = {
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      duration: `${duration}ms`,
      ip: req.ip,
      userAgent: req.get('user-agent'),
      requestId: req.headers['x-request-id'],
    };

    if (res.statusCode >= 400) {
      logger.warn('Request completed with error', logData);
    } else {
      logger.info('Request completed', logData);
    }
  });

  next();
}
```

### 3.13 Routes

```typescript
// services/user-service/src/routes/user.routes.ts
import { Router } from 'express';

import { UserController } from '../controllers/user.controller';
import { authMiddleware } from '../middleware/auth.middleware';

const router = Router();
const userController = new UserController();

// Public routes
router.post('/register', (req, res, next) => userController.register(req, res, next));
router.post('/login', (req, res, next) => userController.login(req, res, next));

// Protected routes
router.get('/profile', authMiddleware, (req, res, next) =>
  userController.getProfile(req, res, next),
);
router.patch('/profile', authMiddleware, (req, res, next) =>
  userController.updateProfile(req, res, next),
);

export default router;
```

### 3.14 Event Publisher (RabbitMQ)

> **Historical initial implementation — superseded in Phase 2.** This direct publisher
> can lose events when the broker is unavailable after a database commit. Use the
> shared publisher and transactional outbox described in
> [Phase 2](./phase-2-core-services.md#delivery-guarantees-and-contract-evolution);
> this snippet does not guarantee delivery.

```typescript
// services/user-service/src/events/user.events.ts
import amqplib, { Channel, Connection } from 'amqplib';

import { config } from '../config';
import { logger } from '../config/logger';

const EXCHANGE_NAME = 'hoppy_topic_exchange';

let connection: Connection | null = null;
let channel: Channel | null = null;

export async function connectToRabbitMQ(): Promise<void> {
  try {
    connection = await amqplib.connect(config.rabbitmq.url);
    channel = await connection.createChannel();

    // Declare a fanout exchange for user events
    await channel.assertExchange(EXCHANGE_NAME, 'topic', { durable: true });

    logger.info('Connected to RabbitMQ');

    // Handle connection close
    connection.on('close', () => {
      logger.warn('RabbitMQ connection closed. Reconnecting...');
      setTimeout(connectToRabbitMQ, 5000);
    });

    connection.on('error', (err) => {
      logger.error('RabbitMQ connection error', { error: err.message });
    });
  } catch (error) {
    logger.error('Failed to connect to RabbitMQ', {
      error: (error as Error).message,
    });
    // Retry after 5 seconds
    setTimeout(connectToRabbitMQ, 5000);
  }
}

export async function publishUserEvent(
  routingKey: string,
  data: Record<string, unknown>,
): Promise<void> {
  if (!channel) {
    logger.warn('RabbitMQ channel not available. Event not published.', { routingKey });
    return;
  }

  try {
    const message = JSON.stringify({
      event: routingKey,
      data,
      timestamp: new Date().toISOString(),
    });

    channel.publish(EXCHANGE_NAME, routingKey, Buffer.from(message), {
      persistent: true,
      contentType: 'application/json',
    });

    logger.debug(`Event published: ${routingKey}`, { data });
  } catch (error) {
    logger.error('Failed to publish event', {
      routingKey,
      error: (error as Error).message,
    });
  }
}

export async function closeRabbitMQ(): Promise<void> {
  try {
    if (channel) await channel.close();
    if (connection) await connection.close();
    logger.info('RabbitMQ connection closed');
  } catch (error) {
    logger.error('Error closing RabbitMQ', { error: (error as Error).message });
  }
}
```

### 3.15 Swagger Configuration

```typescript
// services/user-service/src/config/swagger.ts
import swaggerJsdoc from 'swagger-jsdoc';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Hoppy User Service API',
      version: '1.0.0',
      description: 'User authentication and profile management for the Hoppy platform',
      contact: {
        name: 'Hoppy Team',
      },
    },
    servers: [
      {
        url: 'http://localhost:3001',
        description: 'Development server (direct)',
      },
      {
        url: 'http://localhost:3000',
        description: 'Development server (via gateway)',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: {
        User: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            email: { type: 'string', format: 'email' },
            username: { type: 'string' },
            firstName: { type: 'string' },
            lastName: { type: 'string' },
            bio: { type: 'string', nullable: true },
            avatar: { type: 'string', format: 'uri', nullable: true },
            interests: { type: 'array', items: { type: 'string' } },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        RegisterRequest: {
          type: 'object',
          required: ['email', 'password', 'username', 'firstName', 'lastName'],
          properties: {
            email: { type: 'string', format: 'email', example: 'alice@example.com' },
            password: {
              type: 'string',
              minLength: 8,
              example: 'SecureP@ss1',
            },
            username: { type: 'string', minLength: 3, example: 'alice_wonder' },
            firstName: { type: 'string', example: 'Alice' },
            lastName: { type: 'string', example: 'Johnson' },
            bio: { type: 'string', example: 'Love hiking and cooking' },
            interests: {
              type: 'array',
              items: { type: 'string' },
              example: ['hiking', 'cooking', 'photography'],
            },
          },
        },
        LoginRequest: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email', example: 'alice@example.com' },
            password: { type: 'string', example: 'SecureP@ss1' },
          },
        },
        AuthResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            message: { type: 'string' },
            data: {
              type: 'object',
              properties: {
                user: { $ref: '#/components/schemas/User' },
                accessToken: { type: 'string' },
                refreshToken: { type: 'string' },
              },
            },
          },
        },
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string' },
            errors: { type: 'object' },
          },
        },
      },
    },
  },
  apis: ['./src/routes/*.ts'],
};

export const swaggerSpec = swaggerJsdoc(options);
```

### 3.16 Express Application

```typescript
// services/user-service/src/app.ts
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';

import { swaggerSpec } from './config/swagger';
import { errorMiddleware } from './middleware/error.middleware';
import { requestLoggingMiddleware } from './middleware/logging.middleware';
import userRoutes from './routes/user.routes';

const app = express();

// ── Security ──
app.use(helmet());
app.use(
  cors({
    origin: process.env.CORS_ORIGIN || '*',
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
  }),
);

// ── Body parsing ──
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ── Logging ──
app.use(requestLoggingMiddleware);

// ── Health check ──
app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'healthy',
    service: 'user-service',
    timestamp: new Date().toISOString(),
  });
});

// ── Swagger documentation ──
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get('/api-docs.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(swaggerSpec);
});

// ── Routes ──
app.use('/api/users', userRoutes);

// ── Error handling (must be last) ──
app.use(errorMiddleware);

export default app;
```

### 3.17 Server Entry Point

```typescript
// services/user-service/src/server.ts
import { config } from './config';
import { logger } from './config/logger';
import { closeRabbitMQ, connectToRabbitMQ } from './events/user.events';
import app from './app';

async function main(): Promise<void> {
  // Connect to RabbitMQ (non-blocking — retries internally)
  connectToRabbitMQ().catch((err) => {
    logger.warn('Initial RabbitMQ connection failed, will retry', {
      error: err.message,
    });
  });

  const server = app.listen(config.port, () => {
    logger.info(`User Service running on port ${config.port}`);
    logger.info(`Swagger docs: http://localhost:${config.port}/api-docs`);
    logger.info(`Environment: ${config.env}`);
  });

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      await closeRabbitMQ();
      logger.info('Server closed');
      process.exit(0);
    });

    // Force shutdown after 10s
    setTimeout(() => {
      logger.error('Could not close connections in time, forcing shutdown');
      process.exit(1);
    }, 10000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error) => {
  logger.error('Failed to start server', { error });
  process.exit(1);
});
```

### 3.18 Route JSDoc Annotations (for Swagger)

Update `user.routes.ts` with OpenAPI annotations:

```typescript
// services/user-service/src/routes/user.routes.ts
import { Router } from 'express';

import { UserController } from '../controllers/user.controller';
import { authMiddleware } from '../middleware/auth.middleware';

const router = Router();
const userController = new UserController();

/**
 * @openapi
 * /api/users/register:
 *   post:
 *     tags: [Users]
 *     summary: Register a new user
 *     description: Creates a new user account and returns JWT tokens
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RegisterRequest'
 *     responses:
 *       201:
 *         description: User registered successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AuthResponse'
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Email or username already exists
 */
router.post('/register', (req, res, next) => userController.register(req, res, next));

/**
 * @openapi
 * /api/users/login:
 *   post:
 *     tags: [Users]
 *     summary: Login
 *     description: Authenticates a user and returns JWT tokens
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LoginRequest'
 *     responses:
 *       200:
 *         description: Login successful
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AuthResponse'
 *       401:
 *         description: Invalid credentials
 */
router.post('/login', (req, res, next) => userController.login(req, res, next));

/**
 * @openapi
 * /api/users/profile:
 *   get:
 *     tags: [Users]
 *     summary: Get user profile
 *     description: Returns the authenticated user's profile
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User profile
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     user:
 *                       $ref: '#/components/schemas/User'
 *       401:
 *         description: Unauthorized
 */
router.get('/profile', authMiddleware, (req, res, next) =>
  userController.getProfile(req, res, next),
);

/**
 * @openapi
 * /api/users/profile:
 *   patch:
 *     tags: [Users]
 *     summary: Update user profile
 *     description: Updates the authenticated user's profile fields
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               username:
 *                 type: string
 *               firstName:
 *                 type: string
 *               lastName:
 *                 type: string
 *               bio:
 *                 type: string
 *                 nullable: true
 *               avatar:
 *                 type: string
 *                 format: uri
 *                 nullable: true
 *               interests:
 *                 type: array
 *                 items:
 *                   type: string
 *     responses:
 *       200:
 *         description: Profile updated successfully
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 */
router.patch('/profile', authMiddleware, (req, res, next) =>
  userController.updateProfile(req, res, next),
);

export default router;
```

### 3.19 Dockerfile (Multi-Stage Build)

```dockerfile
# services/user-service/Dockerfile

# ── Stage 1: Build ──
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files and install all deps (including devDependencies)
COPY package.json package-lock.json* ./
RUN npm ci

# Copy prisma schema first and generate client
COPY prisma ./prisma
RUN npx prisma generate

# Copy source and build
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ── Stage 2: Production ──
FROM node:20-alpine AS production

WORKDIR /app

# Install dumb-init for proper signal handling
RUN apk add --no-cache dumb-init

# Create non-root user
RUN addgroup -g 1001 -S hoppy && \
    adduser -S hoppy -u 1001 -G hoppy

# Copy package files and install production deps only
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy prisma schema and generated client
COPY prisma ./prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

# Copy built code
COPY --from=builder /app/dist ./dist

# Switch to non-root user
USER hoppy

# Expose port
EXPOSE 3001

# Run prisma migrations then start the app
ENTRYPOINT ["dumb-init", "--"]
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
```

---

## 4. API Gateway

### 4.1 `package.json`

```jsonc
// services/api-gateway/package.json
{
  "name": "@hoppy/api-gateway",
  "version": "1.0.0",
  "private": true,
  "description": "Hoppy API Gateway — routing, auth, rate limiting",
  "main": "dist/server.js",
  "scripts": {
    "build": "tsc",
    "dev": "ts-node-dev --respawn --transpile-only --exit-child src/server.ts",
    "start": "node dist/server.js",
  },
  "dependencies": {
    "cors": "^2.8.5",
    "dotenv": "^16.4.5",
    "express": "^4.19.2",
    "express-rate-limit": "^7.4.0",
    "helmet": "^7.1.0",
    "http-proxy-middleware": "^3.0.0",
    "jsonwebtoken": "^9.0.2",
    "morgan": "^1.10.0",
    "uuid": "^10.0.0",
    "winston": "^3.14.2",
  },
  "devDependencies": {
    "@types/cors": "^2.8.17",
    "@types/express": "^4.17.21",
    "@types/jsonwebtoken": "^9.0.6",
    "@types/morgan": "^1.9.9",
    "@types/node": "^22.5.0",
    "@types/uuid": "^10.0.0",
    "ts-node": "^10.9.2",
    "ts-node-dev": "^2.0.0",
    "typescript": "^5.5.4",
  },
}
```

### 4.2 `tsconfig.json`

```jsonc
// services/api-gateway/tsconfig.json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src",
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"],
}
```

### 4.3 `.env.example` (API Gateway)

```bash
# services/api-gateway/.env.example
NODE_ENV=development
PORT=3000

# JWT — only the access secret (gateway only validates, doesn't issue tokens)
JWT_ACCESS_SECRET=your-super-secret-access-key-change-in-production

# Upstream services
USER_SERVICE_URL=http://localhost:3001

# Redis (for distributed rate limiting in production)
REDIS_URL=redis://:hoppy_redis_secret@localhost:6379

# CORS
CORS_ORIGIN=http://localhost:5173
```

### 4.4 Configuration

```typescript
// services/api-gateway/src/config/index.ts
import dotenv from 'dotenv';

dotenv.config();

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),

  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'default-access-secret',
  },

  services: {
    userService: process.env.USER_SERVICE_URL || 'http://localhost:3001',
  },

  cors: {
    origin: process.env.CORS_ORIGIN || '*',
  },

  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },
} as const;
```

```typescript
// services/api-gateway/src/config/logger.ts
import winston from 'winston';

import { config } from './index';

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  config.env === 'development'
    ? winston.format.combine(winston.format.colorize(), winston.format.simple())
    : winston.format.json(),
);

export const logger = winston.createLogger({
  level: config.env === 'development' ? 'debug' : 'info',
  format: logFormat,
  defaultMeta: { service: 'api-gateway' },
  transports: [new winston.transports.Console()],
});
```

### 4.5 Proxy Configuration

```typescript
// services/api-gateway/src/config/proxy.config.ts
import { config } from './index';

export interface ProxyRoute {
  /** The incoming path prefix to match (e.g., '/api/users') */
  path: string;
  /** The upstream target URL */
  target: string;
  /** Whether this route requires JWT authentication */
  auth: boolean;
  /** Optional path rewrite rules */
  pathRewrite?: Record<string, string>;
}

/**
 * Central routing table. To add a new service,
 * just add an entry here — no other code changes required.
 */
export const proxyRoutes: ProxyRoute[] = [
  {
    path: '/api/users',
    target: config.services.userService,
    auth: false, // Auth is handled per-route inside user-service
  },
  // Future services:
  // { path: '/api/events', target: config.services.eventService, auth: true },
  // { path: '/api/hobbies', target: config.services.hobbyService, auth: true },
];
```

### 4.6 Middleware

#### JWT Validation Middleware (Gateway-level)

```typescript
// services/api-gateway/src/middleware/auth.middleware.ts
import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

import { config } from '../config';
import { logger } from '../config/logger';

/**
 * Public paths that do not require JWT authentication.
 * Patterns use startsWith matching.
 */
const PUBLIC_PATHS = ['/api/users/register', '/api/users/login', '/health', '/api-docs'];

/**
 * Gateway-level JWT validation middleware.
 *
 * This middleware *verifies* the token is valid but does NOT decode
 * or attach the user payload — that's the downstream service's job.
 * The raw `Authorization` header is forwarded as-is.
 */
export function gatewayAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  // Skip auth for public paths
  const isPublic = PUBLIC_PATHS.some((path) => req.path.startsWith(path));
  if (isPublic || req.method === 'OPTIONS') {
    next();
    return;
  }

  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      message: 'Access token required',
    });
    return;
  }

  const token = authHeader.split(' ')[1];

  try {
    // Only verify — do not decode/attach payload
    jwt.verify(token, config.jwt.accessSecret);
    next();
  } catch (error) {
    logger.warn('Gateway JWT validation failed', {
      path: req.path,
      error: (error as Error).message,
    });
    res.status(401).json({
      success: false,
      message: 'Invalid or expired token',
    });
  }
}
```

#### Rate Limiting Middleware

```typescript
// services/api-gateway/src/middleware/rate-limit.middleware.ts
import rateLimit from 'express-rate-limit';

/**
 * Global rate limiter — 100 requests per 15-minute window per IP.
 */
export const globalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests. Please try again later.',
  },
  keyGenerator: (req) => {
    // Use X-Forwarded-For if behind a load balancer
    return (req.headers['x-forwarded-for'] as string) || req.ip || 'unknown';
  },
});

/**
 * Stricter rate limiter for auth endpoints — 20 attempts per 15-minute window.
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again later.',
  },
  keyGenerator: (req) => {
    return (req.headers['x-forwarded-for'] as string) || req.ip || 'unknown';
  },
});
```

#### Request ID Middleware

```typescript
// services/api-gateway/src/middleware/request-id.middleware.ts
import { NextFunction, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';

/**
 * Generates a unique request ID and attaches it to
 * both the request headers (forwarded to upstream) and
 * the response headers (returned to the client).
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const requestId = (req.headers['x-request-id'] as string) || uuidv4();

  // Make it available on the request for downstream services
  req.headers['x-request-id'] = requestId;

  // Return it in the response for client-side tracing
  res.setHeader('X-Request-ID', requestId);

  next();
}
```

#### Error Middleware

```typescript
// services/api-gateway/src/middleware/error.middleware.ts
import { NextFunction, Request, Response } from 'express';

import { logger } from '../config/logger';

export function gatewayErrorMiddleware(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  logger.error('Gateway error', {
    message: err.message,
    stack: err.stack,
  });

  res.status(502).json({
    success: false,
    message: 'Bad gateway — upstream service unavailable',
  });
}
```

#### Logging Middleware

```typescript
// services/api-gateway/src/middleware/logging.middleware.ts
import { NextFunction, Request, Response } from 'express';

import { logger } from '../config/logger';

export function gatewayLoggingMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.info('Gateway request', {
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      duration: `${duration}ms`,
      requestId: req.headers['x-request-id'],
    });
  });

  next();
}
```

> [!NOTE]
> **Architectural Reconciliation — Rate Limiting & Correlation ID Standards:**
> - **Rate Limiting Window & Storage:** Phase 1 initially outlined in-memory rate limiting with a 15-minute window (`100 req/15m`). However, SRS `REQ-GW-002` and `§6.3` mandate minute-based shared distributed counters backed by Redis (`100 requests/minute/IP` with Redis keys `rl:ip:{ipAddress}` expiring after 60 seconds). The production API Gateway implements the Redis-backed 60-second store (with transparent in-memory fallback for offline test suites) and dedicated auth route throttling (20 req/min).
> - **Request & Correlation Traceability:** Phase 1 referenced `X-Request-ID`, whereas SRS `REQ-GW-002`, `§4.1`, and `§6.3` require `X-Correlation-ID` and W3C `traceparent` propagation across all distributed hops. The Gateway unifies both by generating or preserving incoming correlation UUIDs across `X-Correlation-ID` and `X-Request-ID`, propagating W3C `traceparent`, and strictly sanitizing any untrusted inbound `X-User-ID` headers to prevent identity spoofing prior to downstream proxying.

### 4.7 Express Application

```typescript
// services/api-gateway/src/app.ts
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { createProxyMiddleware, Options as ProxyOptions } from 'http-proxy-middleware';

import { config } from './config';
import { logger } from './config/logger';
import { proxyRoutes } from './config/proxy.config';
import { gatewayAuthMiddleware } from './middleware/auth.middleware';
import { gatewayErrorMiddleware } from './middleware/error.middleware';
import { gatewayLoggingMiddleware } from './middleware/logging.middleware';
import { authRateLimiter, globalRateLimiter } from './middleware/rate-limit.middleware';
import { requestIdMiddleware } from './middleware/request-id.middleware';

const app = express();

// ── Security ──
app.use(helmet());
app.use(
  cors({
    origin: config.cors.origin,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
    credentials: true,
  }),
);

// ── Request ID ──
app.use(requestIdMiddleware);

// ── Logging ──
app.use(gatewayLoggingMiddleware);

// ── Rate limiting ──
app.use(globalRateLimiter);
app.use('/api/users/login', authRateLimiter);
app.use('/api/users/register', authRateLimiter);

// ── Gateway health check ──
app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'healthy',
    service: 'api-gateway',
    timestamp: new Date().toISOString(),
  });
});

// ── JWT validation ──
app.use(gatewayAuthMiddleware);

// ── Proxy routes ──
for (const route of proxyRoutes) {
  const proxyOptions: ProxyOptions = {
    target: route.target,
    changeOrigin: true,
    pathRewrite: route.pathRewrite,
    on: {
      proxyReq: (proxyReq, req) => {
        // Forward the request ID to upstream
        const requestId = (req as express.Request).headers['x-request-id'];
        if (requestId) {
          proxyReq.setHeader('X-Request-ID', requestId as string);
        }
      },
      error: (err, _req, res) => {
        logger.error(`Proxy error for ${route.path}`, {
          target: route.target,
          error: err.message,
        });
        (res as express.Response).status(502).json({
          success: false,
          message: `Service unavailable: ${route.path}`,
        });
      },
    },
  };

  logger.info(`Proxy route: ${route.path} → ${route.target}`);
  app.use(route.path, createProxyMiddleware(proxyOptions));
}

// ── 404 fallback ──
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
  });
});

// ── Error handling ──
app.use(gatewayErrorMiddleware);

export default app;
```

### 4.8 Server Entry Point

```typescript
// services/api-gateway/src/server.ts
import { config } from './config';
import { logger } from './config/logger';
import app from './app';

const server = app.listen(config.port, () => {
  logger.info(`API Gateway running on port ${config.port}`);
  logger.info(`Environment: ${config.env}`);
});

// Graceful shutdown
const shutdown = (signal: string) => {
  logger.info(`Received ${signal}. Shutting down...`);
  server.close(() => {
    logger.info('Gateway closed');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
```

### 4.9 Dockerfile

```dockerfile
# services/api-gateway/Dockerfile

# ── Stage 1: Build ──
FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ── Stage 2: Production ──
FROM node:20-alpine AS production

WORKDIR /app

RUN apk add --no-cache dumb-init

RUN addgroup -g 1001 -S hoppy && \
    adduser -S hoppy -u 1001 -G hoppy

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist

USER hoppy

EXPOSE 3000

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/server.js"]
```

---

## 5. Integration Tests

### 5.1 Jest Configuration

```typescript
// services/user-service/tests/jest.config.ts
import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: '..',
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  setupFilesAfterSetup: [],
  testTimeout: 30000,
  verbose: true,
  forceExit: true,
  detectOpenHandles: true,
};

export default config;
```

### 5.2 Integration Test — Full Auth Flow

```typescript
// services/user-service/tests/integration/user.integration.test.ts
import { PrismaClient } from '@prisma/client';
import supertest from 'supertest';

import app from '../../src/app';

const request = supertest(app);
const prisma = new PrismaClient();

// ── Test data ──
const testUser = {
  email: 'integration@test.com',
  password: 'TestP@ssw0rd!',
  username: 'integration_test_user',
  firstName: 'Integration',
  lastName: 'Tester',
  bio: 'I am an integration test user',
  interests: ['testing', 'automation'],
};

// ── Lifecycle ──
beforeAll(async () => {
  // Ensure the database is reachable
  await prisma.$connect();
});

afterAll(async () => {
  // Clean up the test user
  await prisma.user.deleteMany({
    where: { email: testUser.email },
  });
  await prisma.$disconnect();
});

// ══════════════════════════════════════════════
// Test Suite: Register → Login → Get Profile
// ══════════════════════════════════════════════
describe('User Auth Flow (Integration)', () => {
  let accessToken: string;
  let refreshToken: string;
  let userId: string;

  // ─────────────────────────────
  // 1. Registration
  // ─────────────────────────────
  describe('POST /api/users/register', () => {
    it('should register a new user and return tokens', async () => {
      const res = await request.post('/api/users/register').send(testUser).expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('User registered successfully');
      expect(res.body.data.user).toBeDefined();
      expect(res.body.data.user.email).toBe(testUser.email);
      expect(res.body.data.user.username).toBe(testUser.username);
      expect(res.body.data.user.firstName).toBe(testUser.firstName);
      expect(res.body.data.user.lastName).toBe(testUser.lastName);
      expect(res.body.data.user.interests).toEqual(testUser.interests);
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.body.data.refreshToken).toBeDefined();

      // Password should never be returned
      expect(res.body.data.user.password).toBeUndefined();

      userId = res.body.data.user.id;
    });

    it('should reject duplicate email', async () => {
      const res = await request
        .post('/api/users/register')
        .send({ ...testUser, username: 'different_username' })
        .expect(409);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Email already registered');
    });

    it('should reject duplicate username', async () => {
      const res = await request
        .post('/api/users/register')
        .send({ ...testUser, email: 'different@test.com' })
        .expect(409);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Username already taken');
    });

    it('should reject invalid email format', async () => {
      const res = await request
        .post('/api/users/register')
        .send({ ...testUser, email: 'not-an-email' })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.errors.email).toBeDefined();
    });

    it('should reject weak password', async () => {
      const res = await request
        .post('/api/users/register')
        .send({ ...testUser, email: 'weak@test.com', username: 'weak_user', password: '123' })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.errors.password).toBeDefined();
    });

    it('should reject missing required fields', async () => {
      const res = await request.post('/api/users/register').send({}).expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeDefined();
    });
  });

  // ─────────────────────────────
  // 2. Login
  // ─────────────────────────────
  describe('POST /api/users/login', () => {
    it('should login with valid credentials', async () => {
      const res = await request
        .post('/api/users/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Login successful');
      expect(res.body.data.user.email).toBe(testUser.email);
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.body.data.refreshToken).toBeDefined();

      // Store tokens for subsequent tests
      accessToken = res.body.data.accessToken;
      refreshToken = res.body.data.refreshToken;
    });

    it('should reject invalid password', async () => {
      const res = await request
        .post('/api/users/login')
        .send({
          email: testUser.email,
          password: 'WrongP@ss1',
        })
        .expect(401);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Invalid email or password');
    });

    it('should reject non-existent email', async () => {
      const res = await request
        .post('/api/users/login')
        .send({
          email: 'nobody@test.com',
          password: testUser.password,
        })
        .expect(401);

      expect(res.body.success).toBe(false);
    });
  });

  // ─────────────────────────────
  // 3. Get Profile (protected)
  // ─────────────────────────────
  describe('GET /api/users/profile', () => {
    it('should return user profile with valid token', async () => {
      const res = await request
        .get('/api/users/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.user.id).toBe(userId);
      expect(res.body.data.user.email).toBe(testUser.email);
      expect(res.body.data.user.password).toBeUndefined();
    });

    it('should reject request without token', async () => {
      const res = await request.get('/api/users/profile').expect(401);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Access token is required');
    });

    it('should reject request with invalid token', async () => {
      const res = await request
        .get('/api/users/profile')
        .set('Authorization', 'Bearer invalid.token.here')
        .expect(401);

      expect(res.body.success).toBe(false);
    });
  });

  // ─────────────────────────────
  // 4. Update Profile (protected)
  // ─────────────────────────────
  describe('PATCH /api/users/profile', () => {
    it('should update profile fields', async () => {
      const updates = {
        bio: 'Updated bio for testing',
        interests: ['testing', 'automation', 'devops'],
      };

      const res = await request
        .patch('/api/users/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(updates)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.user.bio).toBe(updates.bio);
      expect(res.body.data.user.interests).toEqual(updates.interests);
    });

    it('should reject update without token', async () => {
      await request.patch('/api/users/profile').send({ bio: 'hack' }).expect(401);
    });
  });

  // ─────────────────────────────
  // 5. Health Check
  // ─────────────────────────────
  describe('GET /health', () => {
    it('should return healthy status', async () => {
      const res = await request.get('/health').expect(200);

      expect(res.body.status).toBe('healthy');
      expect(res.body.service).toBe('user-service');
    });
  });
});
```

### 5.3 Running Tests

```bash
# Ensure PostgreSQL is running
docker compose up -d postgres

# Run migrations against the test database
cd services/user-service
cp .env.example .env        # Adjust DATABASE_URL if needed
npx prisma migrate dev --name init

# Run integration tests
npm test
```

> [!TIP]
> For CI, use a separate test database or a `DATABASE_URL` pointing to a fresh schema. The test suite cleans up its own data via `deleteMany` in `afterAll`.

---

## 6. Swagger / OpenAPI Documentation

The Swagger configuration was created in [Section 3.15](#315-swagger-configuration) and mounted in [Section 3.16](#316-express-application). The JSDoc annotations on routes ([Section 3.18](#318-route-jsdoc-annotations-for-swagger)) are automatically picked up by `swagger-jsdoc`.

### 6.1 Accessing the Docs

| Path                                       | Description               |
| ------------------------------------------ | ------------------------- |
| `http://localhost:3001/api-docs`           | Interactive Swagger UI    |
| `http://localhost:3001/api-docs.json`      | Raw OpenAPI JSON spec     |
| `http://localhost:3000/api/users/api-docs` | Via API Gateway (proxied) |

### 6.2 Verify

1. Start the User Service: `npm run dev` (from `services/user-service/`)
2. Open `http://localhost:3001/api-docs` in a browser
3. You should see four endpoints: register, login, get profile, update profile
4. Test the register endpoint directly from the Swagger UI by clicking "Try it out"

---

## 7. GitHub Repository Setup & CI

### 7.1 GitHub Actions Workflow

> 📖 **Full Architecture Document**: See [`docs/CI_CD_PIPELINE.md`](../CI_CD_PIPELINE.md) for the complete polyglot architecture diagram, caching strategy, and status gate design.

The CI workflow (`.github/workflows/ci.yml`) executes parallel validation tracks across Node.js 20 workspaces, Python 3.12 microservices, and Docker Compose infrastructure specifications:

```yaml
# .github/workflows/ci.yml
name: Hoppy CI

on:
  push:
    branches:
      - main
      - develop
      - '**/hoppy-*'
  pull_request:
    branches:
      - main
      - develop
  workflow_dispatch:

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

env:
  CI: true
  NODE_ENV: test

jobs:
  # ──────────────────────────────────────────────────────────────────────────
  # 1. TypeScript Monorepo: Lint, Format, Prisma, Build & Tests
  # ──────────────────────────────────────────────────────────────────────────
  typescript-ci:
    name: TypeScript Services (Node.js 20)
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'npm'

      - name: Install dependencies
        run: npm ci

      - name: Check code formatting (Prettier)
        run: npm run format:check

      - name: Lint TypeScript code (ESLint)
        run: npm run lint

      - name: Generate Prisma Client (User Service)
        run: npm run prisma:generate --workspace=services/user-service

      - name: Build shared package and all services
        run: npm run build

      - name: Run unit test suite
        run: npm test

  # ──────────────────────────────────────────────────────────────────────────
  # 2. Python Matching Service: Lint, Format & Tests
  # ──────────────────────────────────────────────────────────────────────────
  python-ci:
    name: Matching Service (Python 3.12)
    runs-on: ubuntu-latest

    defaults:
      run:
        working-directory: services/matching-service

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Python 3.12
        uses: actions/setup-python@v4
        with:
          python-version: '3.12'
          cache: 'pip'
          cache-dependency-path: services/matching-service/requirements.txt

      - name: Install Python dependencies
        run: |
          python -m pip install --upgrade pip
          pip install -r requirements.txt

      - name: Check Python code formatting (Ruff)
        run: ruff format --check .

      - name: Lint Python code (Ruff)
        run: ruff check .

      - name: Run Python unit tests (Pytest)
        run: pytest

  # ──────────────────────────────────────────────────────────────────────────
  # 3. Docker Compose & Infrastructure Validation
  # ──────────────────────────────────────────────────────────────────────────
  infrastructure-ci:
    name: Infrastructure Configuration Validation
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Validate root docker-compose.yml
        run: docker compose config --quiet

      - name: Validate infra/docker-compose.yml
        run: docker compose -f infra/docker-compose.yml config --quiet

  # ──────────────────────────────────────────────────────────────────────────
  # 4. Status Gate (Single Required Check for Branch Protection)
  # ──────────────────────────────────────────────────────────────────────────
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

### 7.2 Initial Commit Steps

```bash
git init
git add .
git commit -m "feat: phase 1 — user service, api gateway, docker infra"
git branch -M main
git remote add origin https://github.com/<your-org>/hoppy.git
git push -u origin main
```

---

## Verification Checklist

Use this checklist to confirm Phase 1 is complete:

### Infrastructure

- [ ] `docker compose up -d` starts all 4 containers (postgres, mongodb, redis, rabbitmq)
- [ ] `docker compose ps` shows all containers as healthy
- [ ] PostgreSQL is accessible at `localhost:5432`
- [ ] MongoDB is accessible at `localhost:27017`
- [ ] Redis responds to `PING` at `localhost:6379`
- [ ] RabbitMQ management UI loads at `http://localhost:15672`

### User Service

- [ ] `npm run dev` starts the User Service on port 3001
- [ ] `GET /health` returns `{ status: "healthy" }`
- [ ] `POST /api/users/register` creates a user and returns tokens
- [ ] `POST /api/users/login` authenticates and returns tokens
- [ ] `GET /api/users/profile` returns the user (with valid token)
- [ ] `GET /api/users/profile` returns 401 (without token)
- [ ] `PATCH /api/users/profile` updates fields (with valid token)
- [ ] Swagger UI loads at `http://localhost:3001/api-docs`
- [ ] Passwords are never returned in any response

### API Gateway

- [ ] `npm run dev` starts the gateway on port 3000
- [ ] `GET /health` returns healthy
- [ ] Requests to `/api/users/*` are proxied to User Service
- [ ] `X-Request-ID` header is generated and forwarded
- [ ] Rate limiting kicks in after exceeding the threshold
- [ ] Invalid JWTs are rejected at the gateway for protected routes
- [ ] Public routes (`/register`, `/login`) pass through without JWT

### Testing & CI

- [ ] `npm test` passes all integration tests
- [ ] Register → Login → Get Profile flow succeeds end-to-end
- [ ] Duplicate email/username returns 409
- [ ] Validation errors return 400 with descriptive messages
- [ ] GitHub Actions workflow runs lint + test on PR

### Docker Build

- [ ] `docker compose build` builds both service images
- [ ] `docker compose up` runs the entire stack end-to-end
- [ ] Service-to-service communication works inside Docker network

---

## Common Pitfalls & Troubleshooting

### 1. Prisma Client Not Generated

**Symptom:** `Error: @prisma/client did not initialize yet`

**Fix:**

```bash
cd services/user-service
npx prisma generate
```

### 2. Database Connection Refused

**Symptom:** `Error: connect ECONNREFUSED 127.0.0.1:5432`

**Fix:**

- Verify PostgreSQL container is running: `docker compose ps postgres`
- When running the service locally (not in Docker), `DATABASE_URL` should use `localhost`
- When running inside Docker, `DATABASE_URL` should use `postgres` (the service name)

### 3. Docker Networking — Services Can't Find Each Other

**Symptom:** `ECONNREFUSED` from api-gateway to user-service inside Docker

**Fix:** Ensure both services are on the `hoppy-network`:

```bash
docker network inspect hoppy-network
```

Inside Docker Compose, use service names as hostnames (e.g., `http://user-service:3001`).

### 4. JWT Secret Mismatch Between Gateway and User Service

**Symptom:** Gateway accepts token but User Service rejects it, or vice versa.

**Fix:** Both services must share the same `JWT_ACCESS_SECRET`. In `docker-compose.yml`, both reference the same env variable from the root `.env` file.

### 5. Rate Limiter Blocks All Requests During Testing

**Symptom:** Tests fail with 429 Too Many Requests.

**Fix:** Either increase the rate limit window in test environment or set `NODE_ENV=test` and conditionally disable the limiter:

```typescript
if (config.env !== 'test') {
  app.use(globalRateLimiter);
}
```

### 6. `ts-node-dev` Not Finding Prisma Types

**Symptom:** TypeScript errors about missing Prisma types during `npm run dev`.

**Fix:**

```bash
npx prisma generate   # Regenerate the client
```

Make sure `@prisma/client` is in `dependencies` (not `devDependencies`).

### 7. Windows-specific Line Ending Issues

**Symptom:** ESLint or Prettier errors about `CRLF` vs `LF`.

**Fix:** Add a `.gitattributes` file at the repo root:

```
* text=auto eol=lf
*.ts text eol=lf
*.json text eol=lf
*.md text eol=lf
```

### 8. Port Conflicts

**Symptom:** `EADDRINUSE` error on startup.

**Fix:** Check what's using the port and either kill it or change the port in `.env`:

```bash
# Windows
netstat -ano | findstr :3001
# Then kill: taskkill /PID <pid> /F
```

### 9. bcrypt Native Build Failures on Windows

**Symptom:** `npm install` fails with node-gyp / bcrypt compilation errors.

**Fix:** Use `bcryptjs` (pure JS) as a drop-in replacement:

```bash
npm uninstall bcrypt
npm install bcryptjs
npm install -D @types/bcryptjs
```

Then change imports from `import bcrypt from 'bcrypt'` to `import bcrypt from 'bcryptjs'`.

### 10. Prisma Migration Drift

**Symptom:** `prisma migrate dev` warns about drift from the migration history.

**Fix:**

```bash
# Reset the dev database (DESTRUCTIVE — dev only!)
npx prisma migrate reset

# Then re-apply
npx prisma migrate dev --name init
```

---

> [!NOTE]
> **What's Next — Phase 2** will introduce the Event Service (MongoDB/Mongoose), the Hobby/Category Service, inter-service communication via RabbitMQ, and the Recommendation Service (Python/FastAPI). The foundational patterns established here (layered architecture, Docker networking, JWT flow, CI pipeline) will be replicated and extended.
