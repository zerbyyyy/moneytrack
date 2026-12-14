# Image de l'API MoneyTrack. Construire depuis la racine du dépôt :
#   docker build -f backend/Dockerfile .

FROM node:26-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY . .
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
RUN npm run build -w @moneytrack/shared \
 && npm run prisma:generate -w @moneytrack/api \
 && npm run build -w @moneytrack/api \
 && npm prune --omit=dev \
 && mkdir -p backend/node_modules

FROM node:26-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/shared/package.json ./shared/package.json
COPY --from=build --chown=node:node /app/shared/dist ./shared/dist
COPY --from=build --chown=node:node /app/backend/package.json ./backend/package.json
COPY --from=build --chown=node:node /app/backend/node_modules ./backend/node_modules
COPY --from=build --chown=node:node /app/backend/prisma ./backend/prisma
COPY --from=build --chown=node:node /app/backend/dist ./backend/dist
USER node
WORKDIR /app/backend
EXPOSE 3000
# Applique les migrations en attente, puis démarre l'API
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
