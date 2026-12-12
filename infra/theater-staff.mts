import { App, CfnOutput, RemovalPolicy, Stack } from "aws-cdk-lib";
import { AccountRecovery, CfnUserPoolGroup, ClientAttributes, Mfa, StringAttribute, UserPool } from "aws-cdk-lib/aws-cognito";
import { PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";

const stack = new Stack(new App(), "CommunityTheaterDirectory", {
  env: { account: "704834316561", region: "us-east-2" },
  terminationProtection: true,
});
const claims = new NodejsFunction(stack, "StaffClaims", {
  runtime: Runtime.NODEJS_24_X,
  entry: "amplify/functions/staff-signup-pre-token-generation/handler.ts",
  handler: "handler",
});
const staff = new UserPool(stack, "Directory", {
  userPoolName: "community-theater-directory",
  deletionProtection: true,
  removalPolicy: RemovalPolicy.RETAIN,
  selfSignUpEnabled: false,
  signInAliases: { email: true },
  signInCaseSensitive: false,
  autoVerify: { email: true },
  keepOriginal: { email: true },
  accountRecovery: AccountRecovery.EMAIL_ONLY,
  mfa: Mfa.OPTIONAL,
  mfaSecondFactor: { otp: true, sms: false },
  passwordPolicy: {
    minLength: 8, requireDigits: true, requireLowercase: true,
    requireUppercase: true, requireSymbols: true,
  },
  standardAttributes: { email: { required: true, mutable: true } },
  customAttributes: {
    isAdminStaff: new StringAttribute({ mutable: false }),
    isOwner: new StringAttribute({ mutable: true }),
  },
  lambdaTriggers: { preTokenGeneration: claims },
});
const client = staff.addClient("Website", {
  generateSecret: false,
  preventUserExistenceErrors: true,
  enableTokenRevocation: true,
  authFlows: { userSrp: true },
  disableOAuth: true,
  readAttributes: new ClientAttributes()
    .withStandardAttributes({ email: true, emailVerified: true, fullname: true, profilePicture: true })
    .withCustomAttributes("isAdminStaff", "isOwner"),
  // Staff never grant themselves roles through profile edits.
  writeAttributes: new ClientAttributes().withStandardAttributes({ email: true, fullname: true, profilePicture: true }),
});
client.applyRemovalPolicy(RemovalPolicy.RETAIN);
for (const [precedence, groupName] of ["ADMINS", "OWNERS"].entries()) {
  new CfnUserPoolGroup(stack, groupName, {
    groupName, precedence, userPoolId: staff.userPoolId,
  }).applyRemovalPolicy(RemovalPolicy.RETAIN);
}

// Cognito's native import job requires a logging role, never directory access.
const logs = new Role(stack, "ImportLogs", {
  assumedBy: new ServicePrincipal("cognito-idp.amazonaws.com"),
});
logs.addToPolicy(new PolicyStatement({
  actions: ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:DescribeLogStreams", "logs:PutLogEvents"],
  resources: [`arn:aws:logs:${stack.region}:${stack.account}:log-group:/aws/cognito/*`],
}));
new CfnOutput(stack, "StaffPool", { value: staff.userPoolId });
new CfnOutput(stack, "StaffClient", { value: client.userPoolClientId });
new CfnOutput(stack, "ImportLogsArn", { value: logs.roleArn });
