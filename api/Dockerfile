FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY api/package.json ./
RUN npm install

COPY api/prisma ./prisma
RUN npx prisma generate

COPY api/tsconfig.json api/nest-cli.json ./
COPY api/src ./src
COPY data/lotes.geojson ./data/lotes.geojson

RUN npm run build

ENV PORT=3001
ENV UPLOADS_DIR=/app/uploads
ENV FIELDS_GEOJSON_PATH=/app/data/lotes.geojson

EXPOSE 3001

CMD ["sh", "-c", "npx prisma migrate deploy && npm run prisma:seed && exec node dist/main"]
