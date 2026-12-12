# Theater hosting migration

The Gen 3 preview reads its own us-east-2 AppSync API and DynamoDB tables.
The live Gen 2 site remains authoritative. This is a snapshot. Edits and
deletions on either side do not propagate. Media still comes from the original
bucket through a separate read-only guest role. The existing staff user pool
remains the API's authentication provider. Do not remove the Gen 2 stack.

## Manage the independent catalog

Use Node 24 and `npm ci` in a clean checkout. Review the TypeScript stack
in `infra/theater-data.mts`. It shares the schema in `amplify/data/resource.ts`.
The preview deployment does not deploy CDK. Inspect the proposed changes before
any update, especially replacements, permissions, schema changes and indexes.

```sh
export AWS_PROFILE=community-theater AWS_REGION=us-east-2
npx aws-cdk@2.1150.0 --app 'node --import tsx infra/theater-data.mts' diff CommunityTheaterData
```

The stack has termination protection. Each model table has point-in-time
recovery, deletion protection and a retain policy. Guest IAM access cannot
mutate records. Staff mutations require Cognito user-pool authorization.

## Verify the snapshot

Run `uv run --script scripts/catalog-copy.py` for a read-only, paginated
comparison of every item and attribute, including another source read.
The optional `--seed` inserts missing rows only into the new stack with
conditional transactions. A failure may leave completed batches in place.
Rerun the comparison before retrying. Extra or conflicting destination rows
stop the copy. This tool never reconciles updates or deletes.

Before cutover, pause staff edits, take fresh backups, review differences,
reconcile edits and deletions deliberately, and repeat the full comparison.
Keep writes paused until the selected site is verified. After any new-site
writes, reconcile them before rolling back to avoid losing those edits.

## Update the preview

From a reviewed commit, on Node 24 with dependencies installed and AWS CLI
v2 with amplifygen3 available, run `bash scripts/gen3-preview.sh` using the
community-theater profile. The script archives HEAD, reads Gen 2 client
outputs for main, replaces the API and guest pool from the validated CDK
stack outputs, and uploads to the preview environment. The preview uses the
same model metadata as main, so recheck schema parity after schema changes. Local edits,
.env files outside Git and the working directory's amplify_outputs.json
are excluded. Do not commit generated client settings.

The preview-only Next.js proxy allows public GET and HEAD requests and
discourages indexing. The Danger Incorporated link redirects to the live
staff sign-in page. Any staff changes made there affect production. No staff secrets
or Sentry upload token are provided. The production Gen 2
build still uses amplify.yml. Never promote this preview to production.

## Before moving traffic

1. Check plan allowances, runtime logs and recovery windows. Retain the
   original Amplify app, main branch, backend stack and last known good build.
2. Use isolated test accounts and storage to verify Cognito sessions, admin writes,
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
