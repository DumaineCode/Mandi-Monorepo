# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Medusa v2 backend — multi-stage build for a pnpm + turbo monorepo.
#
# IMPORTANT: the Docker build context MUST be the repository root (".")
# because pnpm workspaces need the root lockfile + every member package.json.
# Dockerfile path:        apps/backend/Dockerfile
# Docker context path:    .
# Build stage (target):   runner
# ---------------------------------------------------------------------------

############################
# Base
############################
FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# libc6-compat: glibc shim so native modules (e.g. sharp) work on Alpine/musl
RUN apk add --no-cache libc6-compat
# Use the exact pnpm version pinned in package.json "packageManager"
RUN corepack enable
WORKDIR /server

############################
# Builder
############################
FROM base AS builder
# Toolchain for any native module that has no prebuilt musl binary
RUN apk add --no-cache python3 make g++

# NODE_ENV is deliberately NOT set to production in this stage. `medusa build`
# loads medusa-config.ts, whose production guard throws unless the R2 storage
# variables are present — and a build stage has no business holding storage
# credentials. Setting NODE_ENV here to shrink the image would break the build
# instead, with an error about object storage that points nowhere near the cause.

# 1) Install workspace deps first (this layer is cached until a manifest changes)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json .npmrc ./
COPY apps/backend/package.json ./apps/backend/
COPY apps/storefront/package.json ./apps/storefront/
RUN pnpm install --frozen-lockfile

# 2) Build only the backend -> outputs a self-contained app in .medusa/server
COPY apps/backend ./apps/backend
RUN pnpm --filter @dtc/backend run build

# 3) Install runtime deps INSIDE the standalone build output, pinned by the
#    workspace lockfile.
#
#    This used to be a plain `npm install` inside .medusa/server. That directory
#    has no lockfile, so npm resolved every range from scratch on each build:
#    the same commit could build today and fail tomorrow. It did: a freshly
#    published @aws-sdk/client-dynamodb required @aws-sdk/dynamodb-codec@^3.973.61
#    before registry.npmmirror.com had synced it (ETARGET).
#
#    `pnpm deploy` installs the backend's production dependencies at the exact
#    versions in pnpm-lock.yaml. Notes on the flags:
#    - inject-workspace-packages=true: the non-legacy deploy mode. `--legacy`
#      re-resolves versions and reintroduces the drift described above.
#    - node-linker=hoisted: flat node_modules with no store symlinks, so it
#      copies cleanly into the runner stage, as npm's tree did.
#    - --prod: skips devDependencies (jest, ts-node, SWC, ...). `medusa build`
#      copies package.json verbatim, devDependencies included, so this matters.
#    - --prefer-offline: step 1 already filled the pnpm store, so this needs
#      little or no network. The registry (see .npmrc) is only hit on misses,
#      which also keeps this build IP away from npmjs.org rate limits (E429).
RUN pnpm --filter @dtc/backend deploy /prod/backend \
      --prod --frozen-lockfile --prefer-offline \
      --config.inject-workspace-packages=true \
      --config.node-linker=hoisted && \
    mv /prod/backend/node_modules apps/backend/.medusa/server/node_modules && \
    rm -rf /prod/backend

############################
# Runner
############################
FROM node:22-alpine AS runner
ENV NODE_ENV=production
ENV PORT=9000
WORKDIR /app

# glibc shim, same as the builder stage. Native modules that reach the runtime
# tree (sharp being the usual one) fail to load on musl without it.
RUN apk add --no-cache libc6-compat

# Copy the self-contained server (compiled code + node_modules + built admin)
COPY --from=builder --chown=node:node /server/apps/backend/.medusa/server ./

# No local upload storage on purpose. Uploads go to Cloudflare R2 through the
# file-s3 provider, and this stage sets NODE_ENV=production, where the backend
# refuses to boot without the R2 variables (see medusa-config.ts) — so the
# @medusajs/file-local fallback that used to write to /app/static is
# unreachable in this image.
#
# Do not reintroduce a `VOLUME` here to "be safe": VOLUME creates an ANONYMOUS
# volume per container, which accumulates undeletable-by-compose junk on the
# host and quietly re-enables the exact ephemeral-storage failure R2 replaced.
USER node
EXPOSE 9000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -qO- http://localhost:9000/health || exit 1

# Apply pending DB migrations, then start the API + admin in one process.
CMD ["sh", "-c", "node_modules/.bin/medusa db:migrate && node_modules/.bin/medusa start"]
