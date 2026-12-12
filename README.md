This is a [Next.js](https://nextjs.org) starter for the Community Theater site.

Set `NEXT_PUBLIC_APP_NAME` to white-label the application name across the UI and metadata.

## Quick start

Use Node.js 24 for development, GitHub Actions and Amplify Hosting. With nvm, run

```bash
nvm install
nvm use
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

Start building from [`app/(site)/page.tsx`](app/(site)/page.tsx) and the shared layout in [`app/layout.tsx`](app/layout.tsx).

## TMDB setup

To let the app fetch TMDB data in local and deployed environments, add the server-only bearer token to your environment:

```bash
TMDB_BEARER_TOKEN=your_tmdb_bearer_token
```

Do not use a `NEXT_PUBLIC_` prefix for the TMDB token. TMDB calls run on the server, and the token must not be exposed to the browser.

For Amplify Hosting, make sure the build writes this server env into `.env.production` before `npm run build`. The repo's [amplify.yml](/Users/jweland/code/github.com/johnweland/jackson-community-projects/community-theater/amplify.yml) handles that for `TMDB_BEARER_TOKEN`.

Without that token, TMDB-powered search and trailer enrichment fall back to local fixture behavior or return empty results, depending on the route.

## Scripts

```bash
npm run dev        # local development
npm run lint       # eslint
npm run test       # unit tests
npm run test:unit  # vitest
npm run test:e2e   # playwright with an auto-started dev server
npm run build      # production build
npm run check      # lint + unit tests + build
```

## Git workflow

- Create a branch for each change.
- Open a pull request into `main`.
- GitHub Actions runs lint, unit tests, build, and e2e checks on non-draft PRs.

## Testing notes

- Unit tests live in `tests/unit`.
- End-to-end tests live in `tests/e2e`.
- Playwright launches the app for you, so `npm run test:e2e` works without a separate terminal.

## Next.js docs

This repo uses Next.js 16, so check the local framework docs in `node_modules/next/dist/docs/` before relying on older examples or habits.

Useful references:

- [Next.js App Router docs](https://nextjs.org/docs/app)
- [Playwright docs](https://playwright.dev/docs/intro)
- [Vitest docs](https://vitest.dev/guide/)

## Sentry monitoring

The theater uses [community-theater in Sentry](https://danger-incorporated.sentry.io/issues/?project=4512586791059456).
Copy its [public client DSN](https://danger-incorporated.sentry.io/settings/projects/community-theater/keys/)
into `NEXT_PUBLIC_SENTRY_DSN` in the Amplify Hosting branch's build environment.
For local development use the Git-ignored `.env.local` file. Never put
an auth token in a public variable. The DSN is compiled into the app at build
time. Clear it and rebuild to turn off reporting.

For release tracking and source maps, also provide `SENTRY_ORG=danger-incorporated`,
`SENTRY_PROJECT=community-theater`, and a private `SENTRY_AUTH_TOKEN` to the
production build. In Amplify Gen 2, store the token as a shared secret in
Parameter Store. The hosting build role needs `ssm:GetParameter` on
`/amplify/shared/<app-id>/SENTRY_AUTH_TOKEN`. Only the main branch build
loads it, after backend deployment. Preview builds skip the lookup.
Keep the token out of `.env.production` and browser code.
With any of these three values missing, the DSN still enables runtime reporting.
The build removes client source maps and keeps server maps private. If the
Sentry plugin warns that an upload failed, check the release and its artifacts
in Sentry even if the website deployed successfully.

Start on a test branch with an isolated backend. The existing Amplify build
also runs `ampx pipeline-deploy`, so review backend changes before deploying.
Keep both E2E mode flags unset on every hosted branch. These flags simulate
an owner and bypass real sign-in.

1. Sign in with an approved test account and open the admin dashboard.
2. In Sentry Logs, search for `"Staff operation"`. Look for `stage=signIn`
   followed by `stage=admin` with `outcome=success`. Allow time for batching.
3. In Metrics, group the `theater.staff` counter by stage and outcome.
   These count operations, including repeated layout renders, not unique people.
4. If someone reports a problem, ask for the approximate time and any support
   code on screen. Look for failures in signIn, mfaChallenge, session or
   attributes, then check for admin denied. A denial means the session lacked
   ADMINS. Verify the staff account and its token group assignment before
   changing access. For a rendering error, search Issues by the numeric
   `digest` tag. Check the current schedule before repeating a failed save.

The SDK records browser and server errors, selected staff logs and counters.
Error text is reduced to known categories and selected operation names. The
filters discard request details, staff identities, breadcrumbs and form data.
Session Replay, performance tracing and source map uploads are off. Minified
stack frames can limit diagnosis. A failure before the site loads, or a
browser that blocks telemetry, can leave no client event.

Run `npm test -- tests/unit/monitoring.test.ts tests/unit/admin-access.test.ts`
to check the SDK envelopes in memory and the access-denied path without AWS
credentials or a live Sentry project.
