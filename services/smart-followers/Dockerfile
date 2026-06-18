# API + scheduled sync. Default `SYNC_MODE=noop` avoids Playwright in this image.
# For browser sync, use a Playwright base image and set SYNC_MODE=sync + PLAYWRIGHT_STORAGE_STATE.
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY tsconfig.json ./
COPY migrations ./migrations
COPY src ./src
RUN npm run build

FROM node:20-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY --from=build /app/migrations ./migrations
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh
EXPOSE 3020
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "dist/index.js"]
