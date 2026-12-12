#!/usr/bin/env bash
# Gen 3 Git builds start with a clean checkout. Never use sandbox outputs.
set -euo pipefail
cd "$(dirname "$0")/.."
case "${THEATER_STAGE:-}" in
  preview|production) ;;
  *) echo "Expected THEATER_STAGE=preview or production" >&2; exit 1 ;;
esac
if [[ "${AMPLIFY_ENVIRONMENT_NAME:-$THEATER_STAGE}" != "$THEATER_STAGE" ]]; then
  echo "Amplify environment mismatch" >&2
  exit 1
fi
sha256sum --check infra/preview-backend.sha256
node --import tsx scripts/preview-config.mjs amplify_outputs.json --native
cp -n scripts/gen3-proxy.ts proxy.ts
cmp scripts/gen3-proxy.ts proxy.ts
export NEXT_PUBLIC_GEN3_STAGE="$THEATER_STAGE"
export NEXT_PUBLIC_APP_NAME="Community Theatre" NEXT_PUBLIC_SITE_URL="https://historicstate.theater"
export E2E_TEST_MODE=0 NEXT_PUBLIC_E2E_TEST_MODE=0
if [[ "$THEATER_STAGE" == preview ]]; then
  unset SENTRY_AUTH_TOKEN
fi
# Git source archives may lack .git. Use a content identifier in that case.
release=$(git rev-parse HEAD 2>/dev/null || find app components lib public scripts infra amplify -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha1sum | cut -d' ' -f1)
export NEXT_PUBLIC_GEN3_RELEASE="$release" SENTRY_RELEASE="$release"
exec npx --yes @aws-amplifygen3/adapter-nextjs@1.1.0
