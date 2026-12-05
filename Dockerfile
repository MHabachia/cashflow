# Basis-Image auf Version und Digest festgelegt; Dependabot schlägt Updates vor.
# Stage 1: Dependencies
FROM node:22.23.5-alpine3.24@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS deps
RUN apk add --no-cache libc6-compat python3 make g++
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

# Stage 2: Builder
FROM node:22.23.5-alpine3.24@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

RUN npm run build

# Stage 3: Production Runner (Non-Root)
FROM node:22.23.5-alpine3.24@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV DATABASE_PATH="/data/app.db"
ENV UPLOADS_DIR="/data/uploads"
# Zeitzone für „heute“, Monatsgrenzen und Fälligkeiten (über .env änderbar)
ENV TZ="Europe/Berlin"

RUN apk add --no-cache sqlite su-exec

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

# Anwendungscode gehört root und ist für nextjs nur lesbar. Sonst könnte der
# Laufzeit-Benutzer entrypoint.sh ändern, das beim nächsten Start als root läuft.
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/scripts/entrypoint.sh ./entrypoint.sh
COPY --from=builder /app/scripts/reset-password.mjs ./reset-password.mjs

# Beschreibbar für nextjs bleiben nur /data und der Next.js-Cache.
RUN chmod 0755 ./entrypoint.sh && \
    chmod 0644 ./reset-password.mjs && \
    mkdir -p /data/uploads /app/.next/cache && \
    chown -R nextjs:nodejs /data /app/.next/cache

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/api/health || exit 1

CMD ["./entrypoint.sh"]
