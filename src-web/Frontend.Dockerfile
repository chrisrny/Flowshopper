FROM node:22-alpine AS builder

WORKDIR /System

COPY src-web/Frontend/package.json src-web/Frontend/package-lock.json /System/Frontend/

WORKDIR /System/Frontend

RUN npm ci

COPY src-web/Frontend/ /System/Frontend/

RUN npm run build


FROM nginx:1.27-alpine AS runtime

ENV NGINX_PORT_MIN=8080 \
	NGINX_PORT_MAX=8090 \
	BACKEND_CONF=/etc/nginx/sites-available/backend.conf \
	BACKEND_WAIT=60

RUN apk add --no-cache gettext net-tools \
	&& rm /etc/nginx/conf.d/default.conf \
	&& mkdir -p /etc/nginx/sites-available

COPY nginx.conf /etc/nginx/kaiju.conf.template
COPY nginx-entrypoint.sh /usr/local/bin/nginx-entrypoint.sh

RUN chmod +x /usr/local/bin/nginx-entrypoint.sh

COPY --from=builder /System/Frontend/dist /System/Frontend/dist

HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=6 \
	CMD sh -c 'wget -qO- "http://127.0.0.1:$(cat /tmp/nginx.port)/health" >/dev/null'

ENTRYPOINT ["/usr/local/bin/nginx-entrypoint.sh"]
