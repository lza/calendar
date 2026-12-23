# OCI-compatible production image for managed/serverless container platforms.
# Runtime configuration (PORT, DATABASE_URL, secrets) is injected by the platform.
FROM node:22-bookworm-slim

WORKDIR /app

ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1

# Prisma 7 PostgreSQL adapter and TLS connections require system certificates.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

# Keep the package manager version aligned with package.json.
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate

# The lockfile is part of the reproducible build contract.
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --no-audit

COPY . .

# The build script generates Prisma Client before compiling Next.js.
# No live database connection or production secret is required at build time.
RUN pnpm run build \
  && chown -R node:node /app

ENV NODE_ENV=production

USER node
EXPOSE 3000

CMD ["pnpm", "run", "start"]
