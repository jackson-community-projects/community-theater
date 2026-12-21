# Theater hosting and recovery

Amplify Gen 3 serves historicstate.theater and www.historicstate.theater.
Production and preview share the live us-east-2 AppSync API, DynamoDB tables,
versioned media bucket and Cognito directory. Keep preview public and read-only.
The hosting build never deploys the CDK stacks.

## Staff access

Only owners can invite staff in Admin settings. Cognito emails a temporary
password. Staff choose their password at sign-in and can enroll an authenticator
in Account. Disable former staff instead of deleting accounts. Keep public
registration closed and preserve at least one enabled owner.

Review changes to `infra/theater-staff.mts` separately from the data stack.
CommunityTheaterDirectory has termination protection and its pool has deletion
protection and retention. Its pool and client IDs are pinned in the data stack.
The client cannot write role flags. The claims function in `infra/staff-claims.ts`
derives ADMINS and OWNERS from those flags.

## Manage the catalog

Use Node 24 and `npm ci` in a clean checkout. Review the TypeScript stack
in `infra/theater-data.mts`. It shares the schema in `infra/schema.ts`.
The preview deployment does not deploy CDK. Inspect the proposed changes before
any update, especially replacements, permissions, schema changes and indexes.

```sh
export AWS_PROFILE=community-theater AWS_REGION=us-east-2
npx aws-cdk@2.1150.0 --app 'node --import tsx infra/theater-data.mts' diff CommunityTheaterData
```

The stack has termination protection. Each model table has point-in-time
recovery, deletion protection and a retain policy. Guest IAM access cannot
mutate records. Staff mutations require Cognito user-pool authorization.

## Media

The CDK bucket blocks public access. Its guest role can read only the
approved media prefixes. Gen 3 translates stored URLs from the exact
old S3 hostname to keys for signing in the new bucket. Database records stay
unchanged. Signed photos bypass the image optimizer. Only authenticated identities
can write theater, event and venue-item images and their own avatar folder.
The app cannot delete historical object versions. Keep signup closed because
these permissions assume every provisioned account is a staff member.

## Native Git builds

Use isolated fixtures for local development as described in the README.
Open feature PRs directly to main. The optional pre-prod branch serves public previews.

| Environment | Source | THEATER_STAGE | Build role |
| --- | --- | --- | --- |
| Production | main push | production | CommunityTheaterProductionBuild |
| Preview | pre-prod push or PR from pre-prod | preview | CommunityTheaterPreviewBuild |

GitHub Actions runs PR checks. Amplify deploys from the connected repository.

Both native builds run scripts/gen3-build.sh in a clean checkout.
THEATER_STAGE is a nonsecret Amplify environment variable. A missing or
unrecognized value stops the build. The script generates the public client
configuration from the pinned CDK identifiers and the checked-in schema.
Never use this script for sandbox development. It targets the real Gen 3 catalog.

Preview allows public reads, blocks admin routes, API calls and form submissions,
and requests no indexing. Check it with `node scripts/check-preview.mjs`.
The HTTP proxy does not replace AppSync, storage or directory authorization.
Production uses the independent staff pool and owner-managed invitations.

Backend changes require a separate CDK diff, review and deployment.
After verifying the deployed stack outputs and schema, regenerate the
reviewed file hashes from the repository root and commit them with the change.

```sh
shasum -a 256 infra/theater-staff.mts infra/theater-data.mts infra/staff-directory.ts \
  infra/schema.ts infra/staff-claims.ts \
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

## Recovery

Use the protected Gen 3 stacks, DynamoDB point-in-time recovery and S3 versions
for current data. Restore to separate resources and compare before switching.
Reverting a hosting commit does not roll back the database.

The retired Gen 2 archive in CommunityTheaterLegacyRecovery is historical.
It excludes subsequent edits, passwords and authenticator pairings.
Parameter Store holds encrypted recovery copies under
`/recovery/community-theater/gen2/d6rxi2tgca4uk/`. Hosted builds must never
read from this path. The old media hostname in `lib/amplify/media.mjs`
is still needed to resolve stored URLs against the current bucket.
