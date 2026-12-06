#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
export PATH="$HOME/.local/bin:$PATH"
unset PYTHONPATH PYTHONHOME

RECO_PORT="${RECO_API_PORT:-8001}"
API_PORT="${API_PORT:-8000}"
WEB_PORT="${WEB_PORT:-5173}"
SECRET="${JWT_SECRET:-local-dev-secret}"
BACKEND="$ROOT/src-web/Backend"
AI="$ROOT/src-ai"

say() { printf '\033[1;36m[run-all]\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31m[run-all]\033[0m %s\n' "$*" >&2; exit 1; }

command -v uv >/dev/null || fail "uv is missing. Install it with: curl -LsSf https://astral.sh/uv/install.sh | sh"
command -v npm >/dev/null || fail "npm is missing. Install Node.js 20 or later."
command -v curl >/dev/null || fail "curl is missing."
for port in "$RECO_PORT" "$API_PORT" "$WEB_PORT"; do
	if curl -s -o /dev/null "http://localhost:$port"; then
		fail "Port $port is already in use. Stop what runs there, or set RECO_API_PORT, API_PORT or WEB_PORT."
	fi
done

csv() {
	local found
	found="$(ls assets 2>/dev/null | grep -iE "$1" | head -1 || true)"
	[ -n "$found" ] || fail "No $2 CSV file in assets/."
	echo "assets/$found"
}

say "Preparing the data"
CATALOG="$(csv 'catalog(ue)?\.csv$' catalog)"
ORDERS="$(csv 'orders?\.csv$' orders)"
USERS="$(csv 'users?\.csv$' users)"
mkdir -p flowshopper_resources "$BACKEND/Data"
printf '*\n' > flowshopper_resources/.gitignore
cp "$CATALOG" flowshopper_resources/flowshopper_catalog.csv
cp "$ORDERS" flowshopper_resources/flowshopper_orders.csv
cp "$USERS" flowshopper_resources/flowshopper_users.csv
[ -f "$BACKEND/Data/Catalog.csv" ] || cp "$CATALOG" "$BACKEND/Data/Catalog.csv"

say "Preparing the Python environments"
[ -x "$BACKEND/.venv/bin/python" ] || uv venv -q -p 3.14 "$BACKEND/.venv"
VIRTUAL_ENV="$BACKEND/.venv" uv pip install -q -r "$BACKEND/requirements.txt"
[ -x "$AI/.venv/bin/python" ] || uv venv -q -p 3.12 "$AI/.venv"
VIRTUAL_ENV="$AI/.venv" uv pip install -q -r "$AI/requirements.txt"

convert() {
	[ -z "$(ls -A "$BACKEND/Data/$1" 2>/dev/null)" ] || return 0
	say "Converting the $2 for the backend"
	local path
	path="$(find . -name "$3" -not -path '*/node_modules/*' -not -path '*/.venv/*' | head -1)"
	[ -n "$path" ] || fail "$3 was not found in the repository."
	"$BACKEND/.venv/bin/python" "$path" || { rm -rf "$BACKEND/Data/$1"; fail "$path failed (see the error above). Fix it, then run this script again."; }
}
convert Users users ConvertUsers.py
convert Orders orders ConvertOrders.py

if [ ! -d src-web/node_modules ]; then
	say "Installing the store's dependencies"
	(cd src-web && npm ci)
fi

trap 'trap - INT TERM EXIT; say "Stopping everything"; kill 0 2>/dev/null' INT TERM EXIT

say "Starting the recommendation service on port $RECO_PORT (its models take about 20 seconds to load)"
(cd "$AI" && RECO_API_PORT="$RECO_PORT" .venv/bin/python serve.py 2>&1 | sed -u 's/^/[ai] /') &
for _ in $(seq 1 90); do
	curl -s "http://localhost:$RECO_PORT/health" | grep -q '"ready"' && break
	sleep 2
done
curl -s "http://localhost:$RECO_PORT/health" | grep -q '"ready"' || fail "The recommendation service did not start: see the [ai] lines above."

say "Starting the web backend on port $API_PORT"
(cd "$BACKEND" && ROOT_PATH=/api JWT_SECRET="$SECRET" RECO_DOCKER="localhost:$RECO_PORT" .venv/bin/python -m uvicorn Common:API --port "$API_PORT" 2>&1 | sed -u 's/^/[backend] /') &
for _ in $(seq 1 30); do
	curl -s -o /dev/null "http://localhost:$API_PORT/api/" && break
	sleep 1
done
curl -s -o /dev/null "http://localhost:$API_PORT/api/" || fail "The web backend did not start: see the [backend] lines above."

say "Starting the store on port $WEB_PORT"
(cd src-web && VITE_API_MODE=http VITE_API_URL= API_PROXY="http://localhost:$API_PORT" WEB_PORT="$WEB_PORT" npm run dev 2>&1 | sed -u 's/^/[web] /') &

say "Everything is starting. Open http://localhost:$WEB_PORT once the [web] line says ready. Ctrl+C stops everything."
wait
