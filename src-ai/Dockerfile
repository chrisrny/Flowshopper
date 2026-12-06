# Recommendation service (AI team). Build from the repository root:
#	docker compose -f docker-compose.ai.yml up --build
FROM python:3.12-slim

WORKDIR /app
COPY src-ai/requirements.txt src-ai/requirements.txt
RUN pip install --no-cache-dir -r src-ai/requirements.txt

COPY flowshopper_resources flowshopper_resources
COPY src-ai src-ai

ENV RECO_API_HOST=0.0.0.0 RECO_API_PORT=8000 PYTHONUNBUFFERED=1
EXPOSE 8000
# Models are trained at start-up (about 20 s): healthy once /health answers "ready".
HEALTHCHECK --interval=10s --timeout=3s --start-period=60s --retries=3 \
	CMD python -c "import json, urllib.request; exit(json.load(urllib.request.urlopen('http://localhost:8000/health'))['status'] != 'ready')"
CMD ["python", "src-ai/serve.py"]
