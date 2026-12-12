import type { Context, PreTokenGenerationTriggerEvent } from "aws-lambda";
import { afterEach, expect, it, vi } from "vitest";

import { handler as signUp } from "@/amplify/functions/staff-signup-pre-sign-up/handler";
import { handler as issueToken } from "@/amplify/functions/staff-signup-pre-token-generation/handler";
import { createStaffInviteSignature } from "@/lib/auth/staff-invite";

const base = {
  version: "1",
  region: "us-east-2",
  userPoolId: "test",
  userName: "staff@example.org",
  callerContext: { awsSdkVersion: "test", clientId: "test" },
};
const context = {} as Context;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function invite() {
  const key = "unit-test-only";
  vi.stubEnv("STAFF_SIGNUP_SECRET", key);
  const email = base.userName;
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  return {
    ...base,
    triggerSource: "PreSignUp_SignUp" as const,
    request: {
      userAttributes: { email },
      clientMetadata: {
        staffInviteEmail: email,
        staffInviteExpiresAt: expiresAt,
        staffInviteRole: "staff",
        staffInviteSignature: createStaffInviteSignature(
          { email, expiresAt, role: "staff" },
          key,
        ),
      },
    },
    response: {
      autoConfirmUser: false,
      autoVerifyEmail: false,
      autoVerifyPhone: false,
    },
  };
}

it("confirms an invited user and verifies only their email", async () => {
  const event = invite();
  await signUp(event, context, vi.fn());
  expect(event.response).toEqual({
    autoConfirmUser: true,
    autoVerifyEmail: true,
    autoVerifyPhone: false,
  });
});

it("rejects a changed invite role without logging signing details", async () => {
  const event = invite();
  event.request.clientMetadata.staffInviteRole = "owner";
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(signUp(event, context, vi.fn())).rejects.toThrow(
    /^Invite signature verification failed\.$/,
  );
  expect(log).not.toHaveBeenCalled();
  expect(event.response.autoConfirmUser).toBe(false);
});

it.each([
  { staff: "false", owner: "true", groups: undefined },
  { staff: "true", owner: "false", groups: ["existing", "ADMINS"] },
  { staff: "true", owner: "true", groups: ["existing", "ADMINS", "OWNERS"] },
])(
  "preserves token permissions for staff=$staff owner=$owner",
  async ({ staff, owner, groups }) => {
    const event: PreTokenGenerationTriggerEvent = {
      ...base,
      triggerSource: "TokenGeneration_Authentication",
      request: {
        userAttributes: {
          "custom:isAdminStaff": staff,
          "custom:isOwner": owner,
        },
        groupConfiguration: { groupsToOverride: ["existing"] },
      },
      response: { claimsOverrideDetails: {} },
    };
    await issueToken(event, context, vi.fn());
    expect(
      event.response.claimsOverrideDetails.groupOverrideDetails
        ?.groupsToOverride,
    ).toEqual(groups);
  },
);
