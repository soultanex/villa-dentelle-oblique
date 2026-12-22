#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
mkdir -p server/data
exec .venv/bin/python -m uvicorn server.main:app --host 0.0.0.0 --port 8080
