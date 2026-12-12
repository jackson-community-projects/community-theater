#!/usr/bin/env bash
# Upload only committed files and the same public client settings served by Next.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export AWS_REGION=us-east-2
export AWS_PROFILE="${AWS_PROFILE:-community-theater}"
stage=$(mktemp -d "${TMPDIR:-/tmp}/theater-preview.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
git archive HEAD | tar -x -C "$stage"
cp "$stage/scripts/gen3-preview-proxy.ts" "$stage/proxy.ts"
npx --no-install ampx generate outputs --app-id d6rxi2tgca4uk --branch main --out-dir "$stage"
cd "$stage"
node -e '
  const config = require("./amplify_outputs.json");
  if (!config.auth?.user_pool_id || !config.storage?.bucket_name ||
      !config.data?.url?.startsWith("https://frrrbrjlrvecnfq43s43f6u2sy.appsync-api.us-east-2.amazonaws.com/") ||
      config.data.api_key) throw Error("Unexpected backend. Stopping before upload.");
'
mv amplify_outputs.json gen2-client.json
aws amplifygen3 deploy --app community-theater -e preview
