import type { Context, PreTokenGenerationTriggerEvent } from "aws-lambda";
import { expect, it, vi } from "vitest";

import { handler as issueToken } from "@/infra/staff-claims";

const base = {
  version: "1",
  region: "us-east-2",
  userPoolId: "test",
  userName: "staff@example.org",
  callerContext: { awsSdkVersion: "test", clientId: "test" },
};
const context = {} as Context;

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
