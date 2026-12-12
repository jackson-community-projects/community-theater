import { beforeEach, expect, it, vi } from "vitest";

const send = vi.hoisted(() => {
  vi.stubEnv("STAFF_POOL", "test");
  return vi.fn();
});
vi.mock("@aws-sdk/client-cognito-identity-provider", async importOriginal => ({
  ...await importOriginal<typeof import("@aws-sdk/client-cognito-identity-provider")>(),
  CognitoIdentityProviderClient: class { send = send; },
}));
import { handler } from "../../infra/staff-directory";

const accessToken = "test." + Buffer.from(JSON.stringify({
  client_id: "web", iss: "https://cognito-idp.us-east-2.amazonaws.com/test",
})).toString("base64url") + ".mock";
const account = (Username: string, owner: boolean) => ({
  Username, Enabled: true, UserStatus: "CONFIRMED", UserAttributes: [
    { Name: "custom:isAdminStaff", Value: "true" },
    { Name: "custom:isOwner", Value: String(owner) },
  ],
});
beforeEach(() => {
  vi.stubEnv("STAFF_POOL", "test");
  vi.stubEnv("STAFF_CLIENT", "web");
  vi.stubEnv("AWS_REGION", "us-east-2");
  send.mockReset();
});

it("rejects nonowners and other clients before directory access", async () => {
  send.mockResolvedValueOnce(account("a", false)).mockResolvedValueOnce(account("a", true));
  expect(await handler({ action: "list", accessToken })).toHaveProperty("error");
  vi.stubEnv("STAFF_CLIENT", "other");
  expect(await handler({ action: "list", accessToken })).toHaveProperty("error");
  expect(send).toHaveBeenCalledTimes(2);
});

it("requests a staff-only Cognito email invitation without returning any credentials", async () => {
  send.mockResolvedValueOnce(account("a", true)).mockResolvedValueOnce({});
  expect(await handler({ action: "invite", email: "Staff@example.invalid", accessToken })).toEqual({ ok: true });
  expect(send.mock.calls[1][0].input).toMatchObject({
    Username: "staff@example.invalid", DesiredDeliveryMediums: ["EMAIL"],
    UserAttributes: expect.arrayContaining([{ Name: "custom:isOwner", Value: "false" }]),
  });
});

it.each(["disable","demote","promote","enable"] as const)("rejects self %s", async action => {
  send.mockResolvedValue(account("a", true));
  expect(await handler({ action, username: "a", accessToken })).toHaveProperty("error");
  expect(send).toHaveBeenCalledTimes(2);
});

it("cannot disable an owner", async () => {
  send.mockResolvedValueOnce(account("a", true)).mockResolvedValueOnce(account("b", true));
  expect(await handler({ action: "disable", username: "b", accessToken })).toHaveProperty("error");
  expect(send).toHaveBeenCalledTimes(2);
});

it.each(["disable","enable","promote","demote"] as const)("supports %s on another staff account", async action => {
  send.mockResolvedValueOnce(account("a", true)).mockResolvedValueOnce(account("b", action === "demote")).mockResolvedValueOnce({});
  expect(await handler({ action, username: "b", accessToken })).toEqual({ ok: true });
  expect(send.mock.calls[2][0].input).toMatchObject({ UserPoolId: "test", Username: "b" });
});

it("reads every directory page", async () => {
  send.mockResolvedValueOnce(account("a", true))
    .mockResolvedValueOnce({ Users: [{ Username: "one" }], PaginationToken: "next" })
    .mockResolvedValueOnce({ Users: [{ Username: "two" }] });
  const result = await handler({ action: "list", accessToken });
  expect(result.users?.map(u => u.username)).toEqual(["one","two"]);
});
