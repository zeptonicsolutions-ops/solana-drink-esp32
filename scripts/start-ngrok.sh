#!/usr/bin/env bash
# Tunnel the pay page (port 3000). Leave running while testing pay from phone.
# After start, copy https URL into .env NEXT_PUBLIC_APP_URL and restart web.
set -euo pipefail
PORT="${1:-3000}"
echo "Starting ngrok http $PORT …"
exec ngrok http "$PORT"
