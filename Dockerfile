FROM node:24.21.0-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts playwright.config.ts ./
COPY e2e ./e2e
COPY src ./src
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.28.0-alpine
USER root
RUN rm /etc/nginx/conf.d/default.conf
COPY deploy/frontend.conf.template /etc/nginx/templates/frontend.conf.template
COPY deploy/15-validate-upstream.sh /docker-entrypoint.d/15-validate-upstream.sh
RUN sed -i 's/\r$//' /docker-entrypoint.d/15-validate-upstream.sh && chmod 0555 /docker-entrypoint.d/15-validate-upstream.sh
COPY --from=build /app/dist /usr/share/nginx/html
ENV NGINX_ENVSUBST_FILTER=^API_INTERNAL_URL$
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
