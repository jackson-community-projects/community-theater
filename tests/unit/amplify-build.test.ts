import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";

it.each([
  ["main", "", "success", true, 0],
  ["main", "", "failure", true, 0],
  ["main", "", "success", true, 17],
  ["feature", "", "success", false, 0],
  ["main", "42", "success", false, 0],
] as const)(
  "builds %s (PR %s, lookup %s, requested %s, build exit %i)",
  (branch, pr, lookup, requested, exitCode) => {
    const cwd = mkdtempSync(join(tmpdir(), "amplify-build-"));
    try {
      writeFileSync(
        join(cwd, "aws"),
        `#!/bin/bash
echo "$*" >&2
echo dummy-private-value
[[ "$LOOKUP" == success ]]
`,
        { mode: 0o700 },
      );
      writeFileSync(
        join(cwd, "npm"),
        `#!/bin/bash
[[ "$*" == "run build" ]] || exit 90
[[ "$SENTRY_AUTH_TOKEN" == "$EXPECTED" ]] || exit 91
exit "$BUILD_EXIT"
`,
        { mode: 0o700 },
      );

      const result = spawnSync(
        "bash",
        ["-x", resolve("scripts/amplify-build.sh")],
        {
          cwd,
          encoding: "utf8",
          env: {
            NODE_ENV: "production",
            PATH: cwd + ":/bin:/usr/bin",
            AWS_APP_ID: "test-app",
            AWS_BRANCH: branch,
            AWS_PULL_REQUEST_ID: pr,
            NEXT_PUBLIC_SENTRY_DSN: "test",
            SENTRY_ORG: "test",
            SENTRY_PROJECT: "test",
            LOOKUP: lookup,
            EXPECTED:
              requested && lookup === "success" ? "dummy-private-value" : "",
            BUILD_EXIT: String(exitCode),
          },
        },
      );
      expect(result.status).toBe(exitCode);
      expect(result.stdout + result.stderr).not.toContain(
        "dummy-private-value",
      );
      expect(
        result.stderr.includes(
          "ssm get-parameter --name /amplify/shared/test-app/SENTRY_AUTH_TOKEN --with-decryption",
        ),
      ).toBe(requested);
      expect(result.stderr.includes("Continuing without")).toBe(
        lookup === "failure",
      );
      expect(readdirSync(cwd).sort()).toEqual(["aws", "npm"]);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  },
);
