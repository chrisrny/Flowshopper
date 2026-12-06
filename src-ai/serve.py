"""Starts the recommendation service: python3 src-ai/serve.py (see src-ai/api/README.md)."""
import os

import uvicorn

from api.app import create_app

app = create_app()

if __name__ == "__main__":
	uvicorn.run(app, host=os.environ.get("RECO_API_HOST", "0.0.0.0"), port=int(os.environ.get("RECO_API_PORT", "8000")))
