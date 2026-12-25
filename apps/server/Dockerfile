# Ravenof PvP serveris – vienas Node procesas, engine.ts sukompiliuotas esbuild'u.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run server:build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=build /app/apps/server/dist ./dist
ENV DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
HEALTHCHECK --interval=30s CMD wget -qO- http://localhost:8080/health || exit 1
EXPOSE 8080
CMD ["node", "dist/index.mjs"]
