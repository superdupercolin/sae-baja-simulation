# syntax=docker/dockerfile:1
# Baja design tools: the React app built by Vite, served with the /api routes by Express. Profiles are kept in SQLite
# at /data/baja.db; mount a volume there (docker-compose.yml does) or they go with the container.

# ---- build the front end ----
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY src ./src
RUN npm run build

# ---- run ----
FROM node:24-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/data
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
# the server checks profiles with the same pure modules the browser uses (src/lib, src/engine)
COPY server.js ./
COPY server ./server
COPY src/lib ./src/lib
COPY src/engine ./src/engine
COPY --from=build /app/dist ./dist
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.js"]
