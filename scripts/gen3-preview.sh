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
git diff --quiet HEAD -- amplify/data scripts/preview-catalog.mjs lib/amplify/media.mjs package.json package-lock.json
aws cloudformation describe-stacks --stack-name CommunityTheaterData --query 'Stacks[0]' --output json |
  node --import tsx --input-type=module -e '
    import { readFileSync, writeFileSync } from "node:fs";
    import { generateModelsSync } from "@aws-amplify/graphql-generator";
    import { schema } from "./amplify/data/resource.ts";
    import { previewCatalog } from "./scripts/preview-catalog.mjs";
    const generated = generateModelsSync({ schema: schema.transform().schema, target: "introspection" });
    const model = JSON.parse(generated["model-introspection.json"]);
    const catalog = previewCatalog(model, JSON.parse(readFileSync(0, "utf8")));
    writeFileSync(process.argv[1], JSON.stringify(catalog), { flag: "wx" });
  ' "$stage/catalog-client.json"
cd "$stage"
aws amplifygen3 deploy --app community-theater -e preview
