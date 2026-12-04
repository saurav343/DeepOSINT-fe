#!/bin/sh
set -eu
if ! printf '%s' "${API_INTERNAL_URL:-}" | grep -Eq '^https?://[A-Za-z0-9][A-Za-z0-9.-]*(:[0-9]{1,5})?$'; then
  echo 'Set API_INTERNAL_URL to a plain HTTP(S) origin before starting the frontend.' >&2
  exit 1
fi
