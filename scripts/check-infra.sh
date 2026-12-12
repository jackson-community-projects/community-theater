#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
for stack in theater-staff theater-data preview-delivery; do
  CDK_OUTDIR="cdk.out/$stack" node --import tsx "infra/$stack.mts"
done
node scripts/check-delivery.mjs
