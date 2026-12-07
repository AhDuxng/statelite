FROM node:24-alpine

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN addgroup -S -g 1001 web && adduser -S -u 1001 -G web web

WORKDIR /app

COPY --chown=web:web .next/standalone/ ./
COPY --chown=web:web .next/static/ ./apps/web/.next/static/
COPY --chown=web:web public/ ./apps/web/public/

USER web
WORKDIR /app/apps/web
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/vi/about" || exit 1

CMD ["node", "server.js"]
