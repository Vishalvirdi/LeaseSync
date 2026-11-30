# ---- Stage 1: build the React app ----
FROM node:24-alpine AS build
WORKDIR /app

# Copy only the package files first, so Docker can cache the install step.
COPY package.json package-lock.json ./
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci

COPY client/ client/
RUN npm run build

# ---- Stage 2: the small image that actually runs ----
FROM node:24-alpine AS run
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY client/package.json client/
COPY server/package.json server/
# Server runtime dependencies only: no Vite, no Playwright.
RUN npm ci --omit=dev --workspace server && npm cache clean --force

COPY server/ server/
COPY --from=build /app/client/dist client/dist

# Don't run as root inside the container.
USER node
EXPOSE 3000
CMD ["node", "server/src/index.js"]
