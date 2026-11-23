# Mock of the recommendation API

A fake recommendation service for the Web team. It answers on every address of the
recommendation API with **one fixed answer**, in the format of [CONTRACT.md](../../CONTRACT.md)
(section 5). There is no model behind it: the products and reasons are always the same.

Use it to build and test the site before the real service is ready. When the real service
is ready, only the address changes.

## Requirements

Python 3.8 or later. Nothing to install (standard library only).

## Launch

From the root of the repository:

```bash
python3 reco-service/mock/mock_server.py
```

It prints `Fake recommendation API on http://localhost:8000` and keeps running until you
press `Ctrl+C` (the `KeyboardInterrupt` message that follows is normal).

## Try it

With the mock running, open in a browser:

- http://localhost:8000/recommendations/popular
- http://localhost:8000/recommendations/buy-it-again?villager_id=V-0042

Or from a terminal:

```bash
curl "http://localhost:8000/recommendations/similar?product_id=FS-0001"
curl -X POST http://localhost:8000/events -d '{"events": []}'
```

## What it answers

| Request | Answer |
|---|---|
| `GET /recommendations/popular`, `/usual`, `/buy-it-again`, `/similar`, `/for-you` | `200` with one product and its reason |
| `POST /recommendations/rerank` | `200` with the same `product_ids`, in the same order |
| `POST /events` | `202`, every event accepted |
| `POST /villagers` | `201`, the body sent back |
| `PUT /villagers/{id}/preferences` | `200`, the body sent back |
| `DELETE /villagers/{id}` | `204` |
| Any other address | `404` with `{"error": "unknown_endpoint", ...}` |

It does not check parameters and does not return the other errors of the contract. To test
how the site behaves when the service is down, stop the mock.

## Troubleshooting

`OSError: [Errno 98] Address already in use`: another program already uses the port.
Either start the mock on another port (`RECO_MOCK_PORT=8001`), or find what uses it with
`sudo ss -ltnp | grep :8000` (if it is `docker-proxy`, stop the container with
`docker ps` then `docker stop <name>`).
