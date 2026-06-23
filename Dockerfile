FROM node:26-alpine AS base

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

RUN npm run build
RUN npm prune --omit=dev

FROM node:26-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production

COPY --from=base /app/package*.json ./
COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/dist ./dist
COPY --from=base /app/mocks ./mocks
COPY --from=base /app/config ./config

EXPOSE 3000 4001 4002

USER node

CMD ["node", "dist/server.js"]
