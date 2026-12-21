#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="$PWD/.tools/node-v22.14.0-darwin-arm64/bin:$PATH"
export MPLCONFIGDIR="$PWD/.tools/mpl"
api=""
web=""
cleanup() {
  if [ -n "$web" ]; then kill "$web" 2>/dev/null || true; fi
  if [ -n "$api" ]; then kill "$api" 2>/dev/null || true; fi
}
trap cleanup EXIT
trap 'exit 0' INT TERM
if ! curl -fsS http://127.0.0.1:8000/v1/capabilities 2>/dev/null | grep -q '"enabled":true'; then
  scripts/start_local_ai.sh &
  api=$!
  until curl -fsS http://127.0.0.1:8000/health >/dev/null 2>&1; do
    kill -0 "$api" || exit 1
    sleep 1
  done
fi
if ! curl -fsS http://127.0.0.1:5173/try-now 2>/dev/null | grep -q AreyWaah; then
  node_modules/.bin/vite --host 127.0.0.1 --strictPort &
  web=$!
  until curl -fsS http://127.0.0.1:5173/try-now >/dev/null 2>&1; do
    kill -0 "$web" || exit 1
    sleep 1
  done
fi
open http://127.0.0.1:5173/try-now
wait
