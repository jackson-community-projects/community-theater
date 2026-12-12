#!/usr/bin/env bash
# Keep the shared Gen 2 secret out of shell traces, env files and preview builds.
set +x
unset SENTRY_AUTH_TOKEN

if [[ ${AWS_BRANCH:-} == main && -z ${AWS_PULL_REQUEST_ID:-} && -n ${AWS_APP_ID:-} &&
      -n ${NEXT_PUBLIC_SENTRY_DSN:-} && -n ${SENTRY_ORG:-} && -n ${SENTRY_PROJECT:-} ]]; then
  if token=$(aws ssm get-parameter \
    --name "/amplify/shared/$AWS_APP_ID/SENTRY_AUTH_TOKEN" \
    --with-decryption --query Parameter.Value --output text) &&
    [[ -n $token && $token != None ]]; then
    export SENTRY_AUTH_TOKEN="$token"
  else
    echo "Could not load the Sentry build token. Continuing without release and source map uploads." >&2
  fi
fi

exec npm run build
