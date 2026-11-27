# syntax=docker/dockerfile:1
# Image du front : build Vite (Node), puis service statique par nginx non privilégié.
# À construire depuis la racine du dépôt (le front importe ../shared) :
#   docker compose build      ou      docker build -f web/Dockerfile .

# ---------------------------------------------------------------- build
FROM node:22-alpine AS build
WORKDIR /app

# Dépendances d'abord (couche mise en cache tant que les package*.json ne changent pas)
COPY package.json package-lock.json ./
COPY web/package.json web/package.json
RUN npm ci --no-audit --no-fund

COPY tsconfig.base.json ./
COPY shared ./shared
COPY web ./web

# Variables publiques, figées dans le bundle au moment du build (aucun secret ici).
ARG VITE_APPWRITE_ENDPOINT=https://xaw.gouraya.app/v1
ARG VITE_APPWRITE_PROJECT_ID=battleship
ARG VITE_APPWRITE_DATABASE_ID=battleship
ENV VITE_APPWRITE_ENDPOINT=$VITE_APPWRITE_ENDPOINT \
    VITE_APPWRITE_PROJECT_ID=$VITE_APPWRITE_PROJECT_ID \
    VITE_APPWRITE_DATABASE_ID=$VITE_APPWRITE_DATABASE_ID

RUN npm --workspace web run build

# ---------------------------------------------------------------- runtime
FROM nginxinc/nginx-unprivileged:1.28-alpine

# Hôte Appwrite autorisé dans la Content-Security-Policy (connect-src https:// et wss://).
ENV APPWRITE_HOST=xaw.gouraya.app

# Le gabarit est rendu au démarrage (envsubst) dans /etc/nginx/conf.d/default.conf
COPY web/nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY web/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/web/dist /usr/share/nginx/html

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
