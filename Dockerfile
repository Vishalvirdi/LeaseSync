# ---- Stage 1: build the React app and generate the Prisma client ----
FROM node:24-alpine AS build
WORKDIR /app

# Copy only the package files first, so Docker can cache the install step.
COPY package.json package-lock.json ./
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci

COPY client/ client/
COPY server/prisma server/prisma
COPY server/prisma.config.js server/
# `prisma generate` reads the config, which needs a DATABASE_URL to exist.
# It doesn't connect, so a placeholder is fine; the real one is set at runtime.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm run build

# ---- Stage 2: the small image that actually runs ----
FROM node:24-alpine AS run
WORKDIR /app
ENV NODE_ENV=production

# Prisma's migration engine needs OpenSSL on Alpine.
RUN apk add --no-cache openssl

COPY package.json package-lock.json ./
COPY client/package.json client/
COPY server/package.json server/
# Server runtime dependencies only (includes the Prisma CLI for migrations;
# no Vite, no Playwright).
RUN npm ci --omit=dev --workspace server && npm cache clean --force

COPY server/ server/
COPY --from=build /app/server/src/generated server/src/generated
COPY --from=build /app/client/dist client/dist

# Don't run as root inside the container.
USER node
WORKDIR /app/server
EXPOSE 3000
# Apply any new database migrations, then start the server.
# Render sets PORT, DATABASE_URL, DIRECT_URL and SESSION_SECRET.
CMD ["npm", "run", "start:prod"]
