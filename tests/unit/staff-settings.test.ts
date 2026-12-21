import { beforeEach, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";

import {
  changeStaffAccess,
  createStaffInviteFromSettingsAction,
  setStaffOwnerStatusAction,
} from "@/app/(admin)/admin/settings/actions";
import { managedStaffDirectory } from "@/lib/auth/managed-directory";
import { getStaffSession } from "@/lib/auth/server";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/managed-directory", () => ({ managedStaffDirectory: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ getStaffSession: vi.fn() }));

const invite = () => {
  const form = new FormData();
  form.set("email", "  Staff@Example.org ");
  return createStaffInviteFromSettingsAction({}, form);
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getStaffSession, { partial: true }).mockResolvedValue({
    isAuthenticated: true, isAdmin: true, isOwner: true,
  });
});

it("invites by email without creating a public registration link", async () => {
  expect(await invite()).toEqual({ sent: true, email: "staff@example.org" });
  expect(managedStaffDirectory).toHaveBeenCalledWith({ action: "invite", email: "staff@example.org" });
  expect(revalidatePath).toHaveBeenCalledWith("/admin/settings");
});

it("rejects invitations from non-owner admins", async () => {
  vi.mocked(getStaffSession, { partial: true }).mockResolvedValue({
    isAuthenticated: true, isAdmin: true, isOwner: false,
  });
  expect(await invite()).toHaveProperty("error");
  expect(managedStaffDirectory).not.toHaveBeenCalled();
});

it("does not fall back to a signup link when the directory is unavailable", async () => {
  vi.mocked(managedStaffDirectory).mockRejectedValueOnce(new Error("internal details"));
  expect(await invite()).toEqual({ email: "staff@example.org", error: expect.stringMatching(/^Invitation failed/) });
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("uses reversible directory operations and rejects deletion", async () => {
  await changeStaffAccess("disable", "staff");
  await changeStaffAccess("enable", "staff");
  await setStaffOwnerStatusAction("staff", true);
  await setStaffOwnerStatusAction("staff", false);
  // Simulate an untyped request to the server action.
  // @ts-expect-error deletion is deliberately outside the action's interface
  await expect(changeStaffAccess("delete", "staff")).rejects.toThrow("Invalid action");
  expect(vi.mocked(managedStaffDirectory).mock.calls).toEqual(
    ["disable", "enable", "promote", "demote"].map(action => [{ action, username: "staff" }]),
  );
});
