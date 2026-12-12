import { expect, it, vi } from "vitest";
import * as Sentry from "@sentry/nextjs";

it("sends staff metrics, logs and sanitized errors through the SDK", async () => {
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "http://public@127.0.0.1:4319/1");
  vi.stubEnv("NEXT_PUBLIC_GEN3_STAGE", "preview");
  vi.stubEnv("NEXT_PUBLIC_GEN3_RELEASE", "a".repeat(40));
  const { options, recordStaff } = await import("@/lib/monitoring");
  const sent: string[] = [];
  Sentry.init({
    ...options,
    defaultIntegrations: false,
    transport: () => ({
      send: async (envelope: unknown) => {
        sent.push(JSON.stringify(envelope));
        return { statusCode: 200 };
      },
      flush: async () => true,
    }),
  });
  try {
    const secret = "private@example.org";
    const error = Object.assign(new TypeError(secret), { digest: "987654" });
    recordStaff("attributes", "failure", error);
    Sentry.setContext("nextjs", {
      router_path: "/admin/schedule/[id]",
      request_path: secret,
    });
    Sentry.setUser({ email: secret });
    Sentry.addBreadcrumb({ message: secret });
    Sentry.captureException(error, { extra: { signature: secret } });
    await Sentry.flush(2000);
    const payload = sent.join("\n");
    expect(payload).toContain("theater.staff");
    expect(payload).toContain("Staff operation");
    for (const label of ["theater.staff", "Staff operation"]) {
      const envelope = sent.find((item) => item.includes(label));
      expect(envelope).toContain("sentry.environment");
      expect(envelope).toContain("gen3-preview");
      expect(envelope).toContain("sentry.release");
      expect(envelope).toContain("a".repeat(40));
    }
    expect(payload).toContain('"stage"');
    expect(payload).toContain("schedule");
    expect(payload).toContain("TypeError");
    expect(payload).toContain("987654");
    expect(payload).not.toContain(secret);
  } finally {
    await Sentry.close();
    vi.unstubAllEnvs();
  }
});

it("keeps debug IDs aligned with redacted Next.js frames", async () => {
  const { sanitizeError } = await import("@/lib/monitoring");
  const file = "https://private.invalid/_next/static/chunks/app/admin/page-0123.js?invite=secret";
  const id = "6eb0f9fc-50a7-441e-b0de-7c8678e92801";
  const safe = sanitizeError({
    type: undefined,
    debug_meta: { images: [{ type: "sourcemap", code_file: file, debug_id: id }] },
    exception: { values: [{ type: "NoValidAuthTokens", stacktrace: { frames: [
      { filename: file }, { filename: "/var/task/.next/server/chunks/8790.js" },
    ] } }] },
  }, {});
  const frames = safe.exception?.values?.[0]?.stacktrace?.frames;
  expect(safe.debug_meta?.images).toEqual([{ type: "sourcemap", code_file: frames?.[0].filename, debug_id: id }]);
  expect(frames?.[1].filename).toBe(".next/server/chunks/8790.js");
  expect(safe.exception?.values?.[0]?.type).toBe("NoValidAuthTokens");
  expect(JSON.stringify(safe)).not.toMatch(/private|secret|invite|var\/task/);
});
