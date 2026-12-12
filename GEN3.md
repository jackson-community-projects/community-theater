# Theater hosting migration

Gen 3 production and preview share a us-east-2 AppSync API and DynamoDB tables.
The live Gen 2 site remains authoritative. This is a snapshot. Edits and
deletions between Gen 2 and Gen 3 do not propagate. Gen 3 has a separate versioned
S3 bucket with guest reads and scoped staff writes, plus its own Cognito directory.
Do not remove the Gen 2 stack.

## Staff access

Deploy `infra/theater-staff.mts` separately from the data stack using
`npx cdk --app 'node --import tsx infra/theater-staff.mts' diff` before
any updates. Review changes for replacement. CommunityTheaterDirectory
has termination protection and its pool has deletion protection and retention.
Its public pool and client IDs are pinned in the data stack and verified during
backend changes. Keep public registration closed. The website client cannot
write either role flag. The shared pre-token function derives ADMINS and
OWNERS from the copied custom flags. There were no explicit group memberships.

The one-time Cognito import used verified email as the username, with name,
email verification and both role flags. It excluded passwords, old subject IDs
and MFA devices. Never repeat the initial import into a populated pool.
Use Forgot your password? on the Gen 3 production URL with the existing staff email.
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
approved media prefixes. Gen 3 translates stored URLs from the exact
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

## Native Git builds

Develop on feature branches. For local testing use an isolated Amplify sandbox
with its own generated outputs. Open PRs directly to main. The optional
`pre-prod` branch is for public previews only. No merge through it is required.

| Environment | Source | THEATER_STAGE | Build role |
| --- | --- | --- | --- |
| Production | main push | production | CommunityTheaterProductionBuild |
| Preview | pre-prod push or PR from pre-prod | preview | CommunityTheaterPreviewBuild |

GitHub Actions runs PR checks. Amplify deploys from the connected repository.
A push to main also builds Gen 2 until cutover. Keep the old
GEN3_PREVIEW_ENABLED repository variable false. The old GitHub role and OIDC
provider remain in CommunityTheaterDelivery for rollback. Avoid rerunning old
workflows or restoring a preview build that exposes staff routes.

Both native builds run scripts/gen3-build.sh in a clean checkout.
THEATER_STAGE is a nonsecret Amplify environment variable. A missing or
unrecognized value stops the build. The script generates the public client
configuration from the pinned CDK identifiers and the checked-in schema.
Never use this script for sandbox development. It targets the real Gen 3 catalog.

Preview allows public reads, blocks admin routes, API calls and form submissions,
and requests no indexing. Check it with `node scripts/check-preview.mjs`.
The HTTP proxy does not replace AppSync, storage or directory authorization.
Production uses the independent staff pool and owner-managed invitations.
It blocks legacy staff signup and bootstrap pages. Test on its Amplify URL
before routing the domain. Keep initial edits out of the copied data.

Backend changes require a separate CDK diff, review and deployment.
After verifying the deployed stack outputs and schema, regenerate the
reviewed file hashes from the repository root and commit them with the change.

```sh
shasum -a 256 infra/theater-staff.mts infra/theater-data.mts infra/staff-directory.ts \
  amplify/data/resource.ts amplify/functions/staff-signup-pre-token-generation/handler.ts \
  > infra/preview-backend.sha256
```

Compare native client configuration with the deployed stacks after each
backend change using the community-theater profile in us-east-2.

```sh
set -euo pipefail
tmp=$(mktemp -d)
for stack in CommunityTheaterData CommunityTheaterDirectory; do
  aws cloudformation describe-stacks --stack-name "$stack" --query 'Stacks[0]' --output json
done | jq -s . | node --import tsx scripts/preview-config.mjs "$tmp/deployed.json"
node --import tsx scripts/preview-config.mjs "$tmp/native.json" --native
cmp "$tmp/deployed.json" "$tmp/native.json"
```

Keep source map uploads on production. Check the Sentry release, staff
dashboard log and theater.staff counter after the first production deployment.

## Before moving traffic

1. Check plan allowances, runtime logs and recovery windows. Retain the
   original Amplify app, main branch, backend stack and last known good build.
2. Use isolated test accounts and storage to verify Cognito sessions, admin writes,
   S3 uploads, TMDB and Sentry. Recheck these on a production candidate.
3. Confirm the native main deployment SHA and both stack protection settings.
   Check staff provisioning, MFA recovery and email delivery.
4. Freeze edits, compare data and media again, reconcile any changes and
   verify recovery points. Keep the old pipeline available for rollback.
5. Schedule a maintenance window for both historicstate.theater and www.
   Record DNS and domain settings before transfer. If routing or smoke
   tests fail, restore the original domain associations and DNS and resume
   the old pipeline. A code rollback alone does not reverse a domain move.

[AWS Gen 2 backend workflow](https://docs.aws.amazon.com/amplify/latest/userguide/build-with-amplifygen3-amplify-gen2-backend.html)
and [hosting migration guide](https://docs.aws.amazon.com/amplify/latest/userguide/migrate-app.html).
