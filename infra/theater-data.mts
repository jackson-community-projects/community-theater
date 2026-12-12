import { App, CfnOutput, RemovalPolicy, Stack } from "aws-cdk-lib";
import { CfnIdentityPool, CfnIdentityPoolRoleAttachment, UserPool } from "aws-cdk-lib/aws-cognito";
import { Effect, FederatedPrincipal, PolicyStatement, Role } from "aws-cdk-lib/aws-iam";
import { BlockPublicAccess, Bucket, BucketEncryption, HttpMethods, ObjectOwnership } from "aws-cdk-lib/aws-s3";
import { AmplifyData, AmplifyDataDefinition } from "@aws-amplify/data-construct";
import { schema } from "../amplify/data/resource.js";

const app = new App();
const stack = new Stack(app, "CommunityTheaterData", {
  env: { account: "704834316561", region: "us-east-2" },
  terminationProtection: true,
});

// Pinned public outputs of the protected CommunityTheaterDirectory stack.
const staff = UserPool.fromUserPoolId(stack, "Staff", "us-east-2_T8510HPCM");
const staffClient = "3p0mgivfkvci2st77bgajnl3qm";
const identities = new CfnIdentityPool(stack, "Identities", {
  allowUnauthenticatedIdentities: true,
  cognitoIdentityProviders: [{
    clientId: staffClient,
    providerName: staff.userPoolProviderName,
    serverSideTokenCheck: true,
  }],
});

function identityRole(kind: "authenticated" | "unauthenticated") {
  return new Role(stack, kind, {
    assumedBy: new FederatedPrincipal("cognito-identity.amazonaws.com", {
      StringEquals: { "cognito-identity.amazonaws.com:aud": identities.ref },
      "ForAnyValue:StringLike": { "cognito-identity.amazonaws.com:amr": kind },
    }, "sts:AssumeRoleWithWebIdentity"),
  });
}
const guest = identityRole("unauthenticated");
const member = identityRole("authenticated");
new CfnIdentityPoolRoleAttachment(stack, "Roles", {
  identityPoolId: identities.ref,
  roles: { authenticated: member.roleArn, unauthenticated: guest.roleArn },
});

const media = new Bucket(stack, "TheaterMedia", {
  blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
  objectOwnership: ObjectOwnership.BUCKET_OWNER_ENFORCED,
  encryption: BucketEncryption.S3_MANAGED,
  enforceSSL: true,
  versioned: true,
  removalPolicy: RemovalPolicy.RETAIN,
  cors: [{
    allowedOrigins: [
      "https://preview-cjyh--community-theater.amplify.app",
      "https://historicstate.theater",
      "https://www.historicstate.theater",
    ],
    allowedMethods: [HttpMethods.GET, HttpMethods.HEAD],
    allowedHeaders: ["*"],
    exposedHeaders: ["ETag"],
  }],
});
const prefixes = ["posters", "backdrops", "trailers", "theaters", "events", "venue-items"];
// Staff pages validate and sign the same catalog images as public pages.
for (const reader of [guest, member]) {
  reader.addToPolicy(new PolicyStatement({
    actions: ["s3:GetObject"],
    resources: prefixes.map(prefix => media.arnForObjects(`${prefix}/*`)),
  }));
}
new CfnOutput(stack, "MediaBucket", { value: media.bucketName });

const api = new AmplifyData(stack, "Catalog", {
  apiName: "community-theater-catalog",
  definition: AmplifyDataDefinition.fromString(schema.transform().schema),
  authorizationModes: {
    defaultAuthorizationMode: "AMAZON_COGNITO_USER_POOLS",
    userPoolConfig: { userPool: staff },
    identityPoolConfig: {
      identityPoolId: identities.ref,
      authenticatedUserRole: member,
      unauthenticatedUserRole: guest,
    },
  },
});
// Generated IAM policies include mutation fields. Staff writes must use
// user-pool authorization and the schema's ADMINS checks, never guest IAM.
for (const role of [guest, member]) {
  role.addToPolicy(new PolicyStatement({
    effect: Effect.DENY,
    actions: ["appsync:GraphQL"],
    resources: [`${api.resources.graphqlApi.arn}/types/Mutation/*`],
  }));
}
const tables = Object.values(api.resources.cfnResources.cfnTables);
if (tables.length !== 7) throw new Error("Review the model inventory before deploying");
for (const table of tables) {
  table.applyRemovalPolicy(RemovalPolicy.RETAIN);
  table.deletionProtectionEnabled = true;
  table.pointInTimeRecoverySpecification = { pointInTimeRecoveryEnabled: true };
}
new CfnOutput(stack, "CatalogId", { value: api.apiId });
new CfnOutput(stack, "CatalogUrl", { value: api.graphqlUrl });
new CfnOutput(stack, "GuestPool", { value: identities.ref });
new CfnOutput(stack, "StaffPool", { value: staff.userPoolId });
new CfnOutput(stack, "StaffClient", { value: staffClient });
