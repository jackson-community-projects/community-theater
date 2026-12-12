import { afterEach, expect, it, vi } from "vitest";
import config from "../../next.config";
import ProtectedAdminLayout from "@/app/(admin)/admin/layout";
import { getStaffSession } from "@/lib/auth/server";

vi.mock("@/lib/auth/server", () => ({ getStaffSession: vi.fn() }));
vi.mock("@/components/admin/admin-shell", () => ({ AdminShell: vi.fn() }));

afterEach(() => vi.unstubAllEnvs());

it("denies a signed-in account without ADMINS via the Next.js 403 boundary", async () => {
  // Next's compiler normally substitutes this flag from next.config.ts.
  vi.stubEnv(
    "__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS",
    config.experimental?.authInterrupts ? "true" : undefined,
  );
  vi.mocked(getStaffSession, { partial: true }).mockResolvedValue({
    isAuthenticated: true,
    isAdmin: false,
  });
  await expect(ProtectedAdminLayout({ children: null })).rejects.toMatchObject({
    digest: "NEXT_HTTP_ERROR_FALLBACK;403",
  });
});
