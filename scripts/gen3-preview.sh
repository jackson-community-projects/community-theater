#!/usr/bin/env bash
# Upload only committed files and the separate catalog settings.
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
aws cloudformation describe-stacks --stack-name CommunityTheaterData --query 'Stacks[0]' --output json |
  node --input-type=module -e '
    import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
    import { previewCatalog } from "./scripts/preview-catalog.mjs";
    const shared = JSON.parse(readFileSync("amplify_outputs.json", "utf8"));
    const catalog = previewCatalog(shared, JSON.parse(readFileSync(0, "utf8")));
    unlinkSync("amplify_outputs.json");
    writeFileSync("catalog-client.json", JSON.stringify(catalog), { flag: "wx" });
  '
aws amplifygen3 deploy --app community-theater -e preview
