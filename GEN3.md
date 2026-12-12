# Theater hosting migration

The public preview uses the existing us-east-2 Gen 2 backend. It shares the
live public catalog. Do not run mutation tests against it. Use the Playwright
mock environment for admin tests.

## Update the preview

From a reviewed commit, on Node 24 with dependencies installed and AWS CLI
v2 with amplifygen3 available, run `bash scripts/gen3-preview.sh` using the
community-theater profile. The script archives HEAD, reads Gen 2 client
outputs for main, and uploads to the preview environment. Local edits,
.env files outside Git and the working directory's amplify_outputs.json
are excluded. Do not commit generated client settings.

The preview-only Next.js proxy allows public GET and HEAD requests and
discourages indexing. The Danger Incorporated link redirects to the live
staff sign-in page. Any staff changes made there affect production. It does not change AppSync permissions. No staff
configuration or Sentry upload token is provided. The production Gen 2
build still uses amplify.yml. Never promote this preview to production.

## Before moving traffic

1. Check plan allowances, runtime logs and recovery windows. Retain the
   original Amplify app, main branch, backend stack and last known good build.
2. Use an isolated backend to verify real Cognito sessions, admin writes,
   S3 uploads, TMDB and Sentry. The public preview does not cover those.
3. Prepare a protected main-only GitHub Actions workflow with repository
   and branch restricted OIDC. Serialize backend deploys. Disable the old
   automatic build before enabling a second backend deployer. Keep ampx
   pipeline-deploy targeting the existing app ID and main. Generate client
   outputs after it succeeds. Never give pull requests deployment access.
4. Use a separate production build configuration without the preview proxy.
   Configure runtime settings and build-only source map uploads separately.
   Verify live data, staff access and telemetry on the production candidate.
5. Schedule a maintenance window for both historicstate.theater and www.
   Record DNS and domain settings before transfer. If routing or smoke
   tests fail, restore the original domain associations and DNS and resume
   the old pipeline. A code rollback alone does not reverse a domain move.

[AWS Gen 2 backend workflow](https://docs.aws.amazon.com/amplify/latest/userguide/build-with-amplifygen3-amplify-gen2-backend.html)
and [hosting migration guide](https://docs.aws.amazon.com/amplify/latest/userguide/migrate-app.html).
