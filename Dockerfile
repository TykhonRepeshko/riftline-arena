FROM node:24-alpine AS build
WORKDIR /app

RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY index.html styles.css tsconfig.json ./
COPY public/ ./public/
COPY src/ ./src/
COPY tests/ ./tests/
COPY server/ ./server/
RUN pnpm test && pnpm build

FROM node:24-alpine AS duel-server
WORKDIR /app
COPY src/ ./src/
COPY server/ ./server/
USER node
EXPOSE 3000
CMD ["node", "server/duels.mjs"]

FROM nginx:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
EXPOSE 80
