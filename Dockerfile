# 雕刻时光生产镜像。Node 22 满足 package.json 中 Node >=20.19 的要求。
FROM node:22-bookworm-slim

WORKDIR /app
ENV PORT=3000

# Prisma CLI 及 PostgreSQL TLS 连接需要证书/openssl。
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

# 使用 package.json 中固定的 pnpm 版本。
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate

# 整个项目目录一并复制，以便有 pnpm-lock.yaml 时按锁文件安装；
# 若首次尚未生成锁文件，pnpm install 会在镜像构建时解析依赖。
COPY . .
RUN pnpm install --no-frozen-lockfile --no-audit

# 先生成 Prisma Client，再编译 Next.js 生产构建。
RUN pnpm run db:generate && pnpm run build \
  && chown -R node:node /app

USER node
EXPOSE 3000
CMD ["pnpm", "run", "start"]
