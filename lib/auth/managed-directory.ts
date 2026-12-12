import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { fetchAuthSession } from "aws-amplify/auth/server";
import type { DirectoryOperation } from "@/infra/staff-directory";
import { amplifyAuthConfig } from "@/lib/amplify/runtime-config";
import { getStaffSession, runWithAuthServerContext, type StaffDirectoryUser } from "./server";

export async function managedStaffDirectory(operation: DirectoryOperation) {
  const staff = await getStaffSession();
  if (process.env.NEXT_PUBLIC_GEN3_STAGE !== "production" ||
      amplifyAuthConfig.user_pool_id !== "us-east-2_T8510HPCM" ||
      !staff.isAuthenticated || !staff.isAdmin || !staff.isOwner) throw new Error("Owner access required");
  return runWithAuthServerContext(async context => {
    const { credentials, tokens } = await fetchAuthSession(context);
    if (!credentials || !tokens?.accessToken) throw new Error("Sign in again.");
    const lambda = new LambdaClient({ region: "us-east-2", credentials, maxAttempts: 1 });
    const result = await lambda.send(new InvokeCommand({
      FunctionName: "community-theater-directory-operations",
      Payload: Buffer.from(JSON.stringify({ ...operation, accessToken: tokens.accessToken.toString() })),
    }));
    if (result.FunctionError || !result.Payload) throw new Error("Directory unavailable");
    const response = JSON.parse(Buffer.from(result.Payload).toString()) as {
      users?: StaffDirectoryUser[]; error?: string; ok?: boolean;
    };
    if (response.error || !(operation.action === "list" ? response.users : response.ok)) {
      throw new Error(response.error ?? "Directory unavailable");
    }
    return (response.users ?? []).map(user => ({
      ...user, createdAt: user.createdAt ? new Date(user.createdAt) : null,
    }));
  });
}
