# Theater hosting migration

The Gen 3 preview reads its own us-east-2 AppSync API and DynamoDB tables.
The live Gen 2 site remains authoritative. This is a snapshot. Edits and
deletions on either side do not propagate. The preview reads a separate versioned
S3 bucket with guest reads and scoped staff writes. The preview authenticates against its own Cognito directory.
Do not remove the Gen 2 stack.

## Staff access

Deploy `infra/theater-staff.mts` separately from the data stack using
`npx cdk --app 'node --import tsx infra/theater-staff.mts' diff` before
any updates. Review changes for replacement. CommunityTheaterDirectory
has termination protection and its pool has deletion protection and retention.
Its public pool and client IDs are pinned in the data stack and verified by
the preview build. Keep public registration closed. The website client cannot
write either role flag. The shared pre-token function derives ADMINS and
OWNERS from the copied custom flags. There were no explicit group memberships.

The one-time Cognito import used verified email as the username, with name,
email verification and both role flags. It excluded passwords, old subject IDs
and MFA devices. Never repeat the initial import into a populated pool.
Use Forgot your password? on the preview with the existing staff email.
Choose a separate password, then pair a new authenticator in Account.
Keep the original authenticator entry for production. Confirm both roles,
MFA and recovery before cutover. Review any references to changed Cognito
subjects and identity IDs, including future private files. Reconcile staff
changes manually. The two directories are independent.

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

## Verify media

Run `uv run --script scripts/media-copy.py` to compare current keys, file
contents, HTTP metadata, user metadata and tags. The optional `--seed` mode
creates missing keys only. It refuses conflicts, current delete markers
and unexpected destination files. It does not replicate historical versions,
ACLs or future uploads. Keep the original bucket and its versions.

The CDK bucket blocks public access. Its guest role can read only the
approved media prefixes. The preview translates stored URLs from the exact
old S3 hostname to keys for signing in the new bucket. Database records stay
unchanged. Signed photos bypass the image optimizer. Only authenticated identities
can write theater, event and venue-item images and their own avatar folder.
The app cannot delete historical object versions. Keep signup closed because
these permissions assume every provisioned account is a staff member. Before domain transfer, check both snapshots
again during the write freeze, including any new avatars or changed files.

On the original Gen 2 main stack, the bucket and its auto-empty custom
resource were both set to Retain before switching to keepOnDelete. Verify
those retention policies before removing the custom resource in another
environment. Keeping a bucket alone cannot prevent a cleanup handler from
emptying it. Keep versioning enabled and explicitly review future lifecycle
rules that could expire old versions.

## Update the preview

From a reviewed commit, on Node 24 with dependencies installed and AWS CLI
v2 with amplifygen3 available, run `bash scripts/gen3-preview.sh` using the
community-theater profile. The script archives HEAD, generates model metadata
from the checked-in schema, reads the API, staff client, identity pools and
storage settings from validated CDK stack outputs, and uploads to the preview environment. The preview uses the
same model metadata as main, so recheck schema parity after schema changes. Local edits,
.env files outside Git and the working directory's amplify_outputs.json
are excluded. Do not commit generated client settings.

The preview-only Next.js proxy allows public GET and HEAD requests and
discourages indexing. The Danger Incorporated link opens preview sign-in.
The protected layout checks staff access to the dashboard, theaters, screens,
movies, schedule, events and concessions. Next.js server actions check staff sessions and the proxy restricts POST
requests to same-origin action calls on movies, schedules, events and settings.
TMDB search requires staff access and the preview TMDB_BEARER_TOKEN secret.
The directory Lambda validates the Cognito access token and current owner
attributes before listing accounts, changing roles or sending invitations.
Cognito sends real temporary passwords by email. Give recipients the preview
sign-in link separately. Disable accounts instead of deleting them. Never
test invitations with a real address without permission. Direct Cognito
operations such as password resets and MFA setup affect the preview pool.
The proxy is not an authorization boundary for direct AWS calls. Authorized
staff can write to the separate GraphQL API. No shared signup secret or Sentry upload token is required for this preview. The production Gen 2
build still uses amplify.yml. Never promote this preview to production.

## Preview delivery

After a push to main or a manual run on main, GitHub Actions runs the
shared checks and deploys the current main commit when the repository
variable `GEN3_PREVIEW_ENABLED` is `true`. Set it to `false` to pause
future deployments. Check for in-flight builds before manual recovery.
Revert a bad frontend change through a reviewed PR and rerun on main.
Run `node scripts/check-preview.mjs` to repeat the read-only smoke checks.

The CommunityTheaterDelivery stack in `infra/preview-delivery.mts`
trusts GitHub OIDC for this repository's main branch. Only the deploy
job requests a token. CommunityTheaterGitHubPreview reads the two backend
stacks and deploys preview. The preview environment must use
CommunityTheaterPreviewBuild for logs and cache. Keep automation paused
if the original build role is ever restored for recovery.

Backend changes require a separate CDK diff, review and deployment.
After verifying the deployed stack outputs and schema, regenerate the
reviewed file hashes from the repository root and commit them with the change.

```sh
shasum -a 256 infra/theater-staff.mts infra/theater-data.mts infra/staff-directory.ts \
  amplify/data/resource.ts amplify/functions/staff-signup-pre-token-generation/handler.ts \
  > infra/preview-backend.sha256
```

Use the public Sentry DSN on preview and filter for `gen3-preview` and
the deployed commit SHA. Verify a staff dashboard load in logs and the
`theater.staff` counter. Keep the source map upload token out of preview.

## Before moving traffic

1. Check plan allowances, runtime logs and recovery windows. Retain the
   original Amplify app, main branch, backend stack and last known good build.
2. Use isolated test accounts and storage to verify Cognito sessions, admin writes,
   S3 uploads, TMDB and Sentry. Recheck these on a production candidate.
3. Verify the first automatic preview deployment from main. Keep production
   deployment permissions separate. Serialize backend deploys and disable
   the old automatic build before enabling a second production deployer.
   Check staff provisioning, MFA recovery and email delivery.
4. Use a separate production build configuration without the preview proxy.
   Configure runtime settings and build-only source map uploads separately.
   Verify live data, staff access and telemetry on the production candidate.
5. Schedule a maintenance window for both historicstate.theater and www.
   Record DNS and domain settings before transfer. If routing or smoke
   tests fail, restore the original domain associations and DNS and resume
   the old pipeline. A code rollback alone does not reverse a domain move.

[AWS Gen 2 backend workflow](https://docs.aws.amazon.com/amplify/latest/userguide/build-with-amplifygen3-amplify-gen2-backend.html)
and [hosting migration guide](https://docs.aws.amazon.com/amplify/latest/userguide/migrate-app.html).
