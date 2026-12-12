import {
  AdminCreateUserCommand, AdminDisableUserCommand, AdminEnableUserCommand,
  AdminGetUserCommand, AdminUpdateUserAttributesCommand,
  CognitoIdentityProviderClient, GetUserCommand, ListUsersCommand,
} from "@aws-sdk/client-cognito-identity-provider";

export type DirectoryOperation =
  | { action: "list" }
  | { action: "invite"; email: string }
  | { action: "enable" | "disable" | "promote" | "demote"; username: string };

const client = new CognitoIdentityProviderClient({});
const pool = process.env.STAFF_POOL;
const attr = (attributes: { Name?: string; Value?: string }[] | undefined, name: string) =>
  attributes?.find(item => item.Name === name)?.Value;

export async function handler(input: DirectoryOperation & { accessToken: string }) {
  try {
    if (!pool || !process.env.STAFF_CLIENT || !input.accessToken) return { error: "Unauthorized" };
    // Cognito validates the token and returns current attributes, even after a role change.
    const actor = await client.send(new GetUserCommand({ AccessToken: input.accessToken }));
    const payload = JSON.parse(Buffer.from(input.accessToken.split(".")[1], "base64url").toString());
    if (payload.client_id !== process.env.STAFF_CLIENT ||
        payload.iss !== `https://cognito-idp.${process.env.AWS_REGION}.amazonaws.com/${pool}` ||
        !actor.Username || attr(actor.UserAttributes, "custom:isAdminStaff") !== "true" ||
        attr(actor.UserAttributes, "custom:isOwner") !== "true") return { error: "Owner access required" };

    if (input.action === "list") {
      const users = [];
      let PaginationToken: string | undefined;
      do {
        const page = await client.send(new ListUsersCommand({ UserPoolId: pool, PaginationToken }));
        for (const user of page.Users ?? []) users.push({
          username: user.Username, enabled: user.Enabled, status: user.UserStatus,
          email: attr(user.Attributes, "email"), displayName: attr(user.Attributes, "name"),
          isOwner: attr(user.Attributes, "custom:isOwner") === "true", createdAt: user.UserCreateDate,
        });
        PaginationToken = page.PaginationToken;
      } while (PaginationToken);
      return { users };
    }
    if (input.action === "invite") {
      const email = input.email.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) return { error: "Invalid email" };
      await client.send(new AdminCreateUserCommand({
        UserPoolId: pool, Username: email, DesiredDeliveryMediums: ["EMAIL"],
        UserAttributes: [
          { Name: "email", Value: email },
          { Name: "custom:isAdminStaff", Value: "true" },
          { Name: "custom:isOwner", Value: "false" },
        ],
      }));
      return { ok: true };
    }
    const target = { UserPoolId: pool, Username: input.username };
    const user = await client.send(new AdminGetUserCommand(target));
    if (!user.Username || user.Username === actor.Username || user.Username !== input.username ||
        attr(user.UserAttributes, "custom:isAdminStaff") !== "true") return { error: "Invalid staff target" };
    switch (input.action) {
      case "disable":
        if (attr(user.UserAttributes, "custom:isOwner") === "true") return { error: "Demote this owner first" };
        await client.send(new AdminDisableUserCommand(target));
        break;
      case "enable":
        await client.send(new AdminEnableUserCommand(target));
        break;
      case "promote":
      case "demote":
        if (!user.Enabled || user.UserStatus !== "CONFIRMED") return { error: "Active staff required" };
        await client.send(new AdminUpdateUserAttributesCommand({
          ...target, UserAttributes: [{ Name: "custom:isOwner", Value: String(input.action === "promote") }],
        }));
        break;
      default:
        return { error: "Unknown operation" };
    }
    return { ok: true };
  } catch (error) {
    return { error: error instanceof Error && error.name === "UsernameExistsException"
      ? "This email already has an account." : "Staff request failed." };
  }
}
