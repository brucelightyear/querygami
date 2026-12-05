# Contexte de construction : racine du dépôt.
# La compilation produit des fichiers statiques indépendants de l'architecture : elle s'exécute
# une seule fois sur la plateforme de construction, puis est copiée dans chaque variante de nginx.
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM nginx:1.31-alpine
COPY frontend/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
ENV STM_BACKEND_URL=http://backend:8000
EXPOSE 80
