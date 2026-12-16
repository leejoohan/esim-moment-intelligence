FROM node:22-bookworm-slim
WORKDIR /app/backends
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY backends/package*.json ./
COPY backends/prisma/schema.prisma ./prisma/schema.prisma
RUN if [ -f package-lock.json ]; then npm ci --include=dev --no-audit --no-fund; else npm install --include=dev --no-audit --no-fund; fi
COPY backends/ ./
COPY documents/provider-products.json /app/documents/provider-products.json
RUN npx prisma generate && npm run build
ENV NODE_ENV=production
EXPOSE 4000
CMD ["sh", "scripts/start.sh"]
