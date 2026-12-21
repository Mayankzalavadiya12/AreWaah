#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export PYTHONPATH="$PWD/.tools/fashn/src"
export HF_HUB_OFFLINE=1
export TRANSFORMERS_OFFLINE=1
export AREWAAH_ACTIVITY_DB="$PWD/inference/private/activity.sqlite3"
export CLOUDSDK_CONFIG="$HOME/.config/arewaah-gcloud"
if [ -f "$CLOUDSDK_CONFIG/application_default_credentials.json" ]; then
  export GOOGLE_APPLICATION_CREDENTIALS="$CLOUDSDK_CONFIG/application_default_credentials.json"
  export GOOGLE_CLOUD_QUOTA_PROJECT=arewaah
  export AREWAAH_FIRESTORE_SYNC=true
fi
export ENABLE_PAID_PROVIDERS=false
export AREWAAH_LOCAL_PROVIDER=fashn-vton-1.5
export AREWAAH_LOCAL_MODEL_DIR="$PWD/inference/weights/fashn"
export AREWAAH_LOCAL_SHOP=true
export AREWAAH_PUBLIC_CATALOG=true
exec inference/.venv/bin/python -m uvicorn inference.api:app --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
