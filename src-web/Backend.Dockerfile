FROM python:3.14-slim

ENV PYTHONPATH=/System/Backend

WORKDIR /System

RUN apt-get update \
	&& apt-get install -y --no-install-recommends build-essential libpq-dev curl \
	&& rm -rf /var/lib/apt/lists/*

COPY src-web/Backend/requirements.txt /System/Backend/requirements.txt

RUN pip install --no-cache-dir --upgrade pip \
	&& pip install --no-cache-dir -r /System/Backend/requirements.txt

COPY src-web/Backend/ /System/Backend/
COPY .env /System/Backend/

HEALTHCHECK --interval=60s --timeout=5s --start-period=20s --retries=10 \
	CMD sh -c 'P=$(sed -n "s/.*:\\([0-9]\\{1,\\}\\);.*/\\1/p" /etc/nginx/sites-available/backend.conf) && [ -n "$P" ] && curl -fsS "http://127.0.0.1:$P/api/" >/dev/null'

CMD ["python", "/System/Backend/Main.py"]
