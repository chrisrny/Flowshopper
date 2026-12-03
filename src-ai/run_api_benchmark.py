"""Response time per route on the full data: python3 src-ai/run_api_benchmark.py"""
import random
import statistics
import time

from fastapi.testclient import TestClient

from api.app import create_app
from api.service import RecoService

service = RecoService()
client = TestClient(create_app(lambda: service, background=False))
rng = random.Random(0)
villagers = rng.sample(sorted(service.history), 200)
products = rng.sample(sorted(service.product_ids), 200)

print(f"{'route':16} {'median (ms)':>12} {'p95 (ms)':>10}")
for route in ["popular", "usual", "buy-it-again", "for-you", "similar", "rerank"]:
	times = []
	for v, p in zip(villagers, products):
		start = time.perf_counter()
		if route == "rerank":
			r = client.post("/recommendations/rerank", json={"villager_id": v, "product_ids": products[:20]})
		else:
			r = client.get(f"/recommendations/{route}", params={"villager_id": v, "product_id": p})
		times.append(1000 * (time.perf_counter() - start))
		assert r.status_code == 200, r.json()
	print(f"{route:16} {statistics.median(times):12.1f} {statistics.quantiles(times, n=20)[-1]:10.1f}")
