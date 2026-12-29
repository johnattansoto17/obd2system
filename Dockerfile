# ==============================================================================
# Stage 1: Compilar Expo Web (bundle estático optimizado con Metro)
# ==============================================================================
FROM node:24-alpine AS web-builder

WORKDIR /app

ARG EXPO_PUBLIC_API_URL=""
ARG EXPO_PUBLIC_API_KEY=""
ENV EXPO_PUBLIC_API_URL=$EXPO_PUBLIC_API_URL
ENV EXPO_PUBLIC_API_KEY=$EXPO_PUBLIC_API_KEY
ENV EXPO_NO_TELEMETRY=1

COPY package.json package-lock.json ./
RUN npm ci

COPY app.json babel.config.js tsconfig.json App.tsx ./
COPY src ./src

RUN npx expo export --platform web --output-dir dist-web

# ==============================================================================
# Stage 2: Runtime mínimo (Node 24 Alpine sin node_modules en producción)
# Sirve API REST (/api/*), Reportes públicos (/r/:id) y Expo Web (/dist-web)
# ==============================================================================
FROM node:24-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000
ENV HOST=0.0.0.0
ENV DATA_FILE=/data/scans.json
ENV WEB_DIST_DIR=/app/dist-web

# Copia solo el bundle Web compilado + servidor + dominio puro compartido
COPY --from=web-builder /app/dist-web ./dist-web
COPY server ./server
COPY src/types ./src/types
COPY src/diagnostics ./src/diagnostics
COPY src/services/ScanHistoryService.ts ./src/services/ScanHistoryService.ts
COPY src/services/WorkshopReportService.ts ./src/services/WorkshopReportService.ts
COPY src/transport/ObdTransport.ts ./src/transport/ObdTransport.ts

RUN mkdir -p /data && chown -R node:node /app /data
USER node

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1

CMD ["node", "--import", "./server/ts-resolve.mjs", "server/src/index.ts"]
