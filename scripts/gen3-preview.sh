#!/usr/bin/env bash
# Upload only committed files and the separate catalog settings.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export AWS_REGION=us-east-2
if [[ "${GITHUB_ACTIONS:-}" == true ]]; then
  [[ "$GITHUB_REPOSITORY" == jackson-community-projects/community-theater && "$GITHUB_REF" == refs/heads/main ]]
  [[ "$GITHUB_SHA" == "$(git rev-parse HEAD)" && "$GITHUB_SHA" == "$(git ls-remote origin refs/heads/main | cut -f1)" ]]
  [[ "$(aws sts get-caller-identity --query Arn --output text)" == arn:aws:sts::704834316561:assumed-role/CommunityTheaterGitHubPreview/* ]]
  role=$(aws amplifygen3 env get --app community-theater -e preview --output json | jq -er '.EnvironmentRoleArn')
  [[ "$role" == arn:aws:iam::704834316561:role/CommunityTheaterPreviewBuild ]]
else
  export AWS_PROFILE="${AWS_PROFILE:-community-theater}"
fi
stage=$(mktemp -d "${TMPDIR:-/tmp}/theater-preview.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
git archive HEAD | tar -x -C "$stage"
cp "$stage/scripts/gen3-preview-proxy.ts" "$stage/proxy.ts"
git diff --quiet HEAD -- amplify/data scripts lib/amplify/media.mjs package.json package-lock.json
git rev-parse HEAD > "$stage/preview-release.txt"
for stack in CommunityTheaterData CommunityTheaterDirectory; do
  aws cloudformation describe-stacks --stack-name "$stack" --query 'Stacks[0]' --output json
done | jq -s . | node --import tsx scripts/preview-config.mjs "$stage/catalog-client.json"
cd "$stage"
aws amplifygen3 deploy --app community-theater -e preview
