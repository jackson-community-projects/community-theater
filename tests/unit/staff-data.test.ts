import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getStaffSession: vi.fn(), runWithAuthServerContext: vi.fn() }));
vi.mock("@/lib/auth/server", () => mocks);
vi.mock("@/lib/amplify/runtime-config", () => ({ amplifyConfig: {} }));
vi.mock("@/lib/amplify/storage", () => ({}));
vi.mock("aws-amplify/data/server", () => ({ generateClient: () => ({}) }));
import { listTheatersFromAmplify } from "@/lib/amplify/server";

it("redirects guests before parallel admin page data loaders can start GraphQL", async () => {
  mocks.getStaffSession.mockResolvedValue({ isAuthenticated: false });
  await expect(listTheatersFromAmplify()).rejects.toMatchObject({ digest: expect.stringContaining("/admin/sign-in") });
  expect(mocks.runWithAuthServerContext).not.toHaveBeenCalled();
});

it("allows the signed-in staff request", async () => {
  mocks.getStaffSession.mockResolvedValue({ isAuthenticated: true, isAdmin: true });
  mocks.runWithAuthServerContext.mockResolvedValue({ data: [] });
  await expect(listTheatersFromAmplify()).resolves.toEqual({ data: [] });
});
