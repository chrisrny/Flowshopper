"""Fake recommendation API (CONTRACT.md v0.1.0), for the Web team.

Always gives the same answers, in the format of the contract.
No model, no install: python3 mock_server.py  ->  http://localhost:8000
"""
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse

# Real product ids from the catalog. The figures in the reasons are invented.
ANSWERS = {
    "/recommendations/popular": ("popular", "FS-0001", "Bought by 34 villagers this month"),
    "/recommendations/usual": ("usual", "FS-0001", "In 8 of your last 10 orders"),
    "/recommendations/buy-it-again": ("buy_it_again", "FS-0001", "You usually buy it every 2 weeks"),
    "/recommendations/similar": ("similar", "FS-0013", "Same kind of bread, cheaper: 83 bells instead of 173"),
    "/recommendations/for-you": ("for_you", "FS-0003", "Villagers who buy your usual baguette also buy this"),
}


class Mock(BaseHTTPRequestHandler):
    def reply(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(data)

    def read_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(length) or b"{}")

    def do_GET(self):
        path = urlparse(self.path).path
        if path not in ANSWERS:
            return self.reply(404, {"error": "unknown_endpoint", "message": f"No endpoint {path}"})
        feature, product_id, reason = ANSWERS[path]
        self.reply(200, {
            "request_id": "r-mock",
            "feature": feature,
            "status": "ok",
            "items": [{"product_id": product_id, "score": 0.9, "reason": reason}],
            "model_version": "mock-0.1.0",
        })

    def do_POST(self):
        body = self.read_body()
        if self.path == "/events":
            return self.reply(202, {"accepted": len(body.get("events", [])), "rejected": []})
        if self.path == "/recommendations/rerank":  # returns the same order, unchanged
            return self.reply(200, {"request_id": "r-mock", "feature": "search", "status": "ok",
                                    "product_ids": body.get("product_ids", [])})
        if self.path == "/villagers":
            return self.reply(201, body)
        self.reply(404, {"error": "unknown_endpoint", "message": f"No endpoint {self.path}"})

    def do_PUT(self):  # /villagers/{id}/preferences
        self.reply(200, self.read_body())

    def do_DELETE(self):  # /villagers/{id}
        self.send_response(204)
        self.end_headers()


if __name__ == "__main__":
    port = int(os.environ.get("RECO_MOCK_PORT", "8000"))
    print(f"Fake recommendation API on http://localhost:{port}")
    HTTPServer(("", port), Mock).serve_forever()
