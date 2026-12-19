# The hosted test site: the API server that also serves the built web pages (ARCH-hosted-test 8).
# Build context is the repository root (set the service's root directory to the repository root).
# No setting is baked in: every HOSTED_* and LLM_* value is a Railway variable.
FROM node:26-bookworm-slim

WORKDIR /app

# Dependencies first, so this layer is reused while only source changes.
# NODE_ENV is not set to production: the build needs Vite and the start needs tsx (both dev dependencies).
COPY package.json package-lock.json .npmrc ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY infra/package.json infra/
RUN npm ci

# .dockerignore keeps secrets, documents and local data out.
COPY . .
RUN npm run build:hosted

# Non-root by default (user id 1000). The volume is mounted as root, so the service variable RAILWAY_RUN_UID=0 is set on this service; see deploy/railway/README.md.
USER node

# The same command as `npm run start:hosted`, without npm in between so stop signals reach Node.
CMD ["node", "--import", "tsx", "backend/src/local/hosted/server.ts"]
