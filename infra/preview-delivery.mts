import { App, CfnOutput, RemovalPolicy, Stack } from "aws-cdk-lib";
import { CfnOIDCProvider, FederatedPrincipal, PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";

const account = "704834316561";
const region = "us-east-2";
const stack = new Stack(new App(), "CommunityTheaterDelivery", {
  env: { account, region }, terminationProtection: true,
});
const appArn = `arn:aws:amplifygen3:${region}:${account}:app/community-theater`;
const preview = `${appArn}/environment/preview`;
const issuer = "token.actions.githubusercontent.com";
const github = new CfnOIDCProvider(stack, "GitHub", {
  url: `https://${issuer}`, clientIdList: ["sts.amazonaws.com"],
});
github.applyRemovalPolicy(RemovalPolicy.RETAIN);

const deployer = new Role(stack, "GitHubPreview", {
  roleName: "CommunityTheaterGitHubPreview",
  assumedBy: new FederatedPrincipal(github.ref, {
    StringEquals: {
      [`${issuer}:aud`]: "sts.amazonaws.com",
      [`${issuer}:sub`]: "repo:jackson-community-projects/community-theater:ref:refs/heads/main",
    },
  }, "sts:AssumeRoleWithWebIdentity"),
});
function permit(actions: string[], resources: string[]) {
  deployer.addToPolicy(new PolicyStatement({ actions, resources }));
}
// Source uploads have no resource ARN. Starting a deployment is independently scoped.
deployer.addToPolicy(new PolicyStatement({
  actions: ["amplifygen3:CreateSourceUpload"], resources: ["*"],
  conditions: { StringEquals: { "aws:RequestedRegion": region } },
}));
permit(["amplifygen3:GetApp"], [appArn]);
permit(["amplifygen3:CreateDeployment", "amplifygen3:GetEnvironment", "amplifygen3:ListAliases"], [preview]);
permit(["amplifygen3:GetAlias"], [`${preview}/alias/*`]);
permit(["amplifygen3:GetDeployment"], [`${preview}/deployment/*`]);
permit(["cloudformation:DescribeStacks"], ["CommunityTheaterData", "CommunityTheaterDirectory"].map(
  name => `arn:aws:cloudformation:${region}:${account}:stack/${name}/*`
));

function buildRole(name: string, environment: "preview" | "production") {
  const target = `${appArn}/environment/${environment}`;
  const build = new Role(stack, name, {
    roleName: `CommunityTheater${name}`,
    assumedBy: new ServicePrincipal("amplifygen3.amazonaws.com", {
      conditions: { StringEquals: { "aws:SourceAccount": account, "aws:SourceArn": target } },
    }),
  });
  const logs = ["build", `${environment}/runtime-logs.local`].map(
    path => `arn:aws:logs:${region}:${account}:log-group:/aws/amplifygen3/community-theater/${path}`
  );
  build.addToPolicy(new PolicyStatement({
    actions: ["logs:CreateLogStream", "logs:PutLogEvents"],
    resources: logs.map(group => `${group}:log-stream:*`),
  }));
  build.addToPolicy(new PolicyStatement({
    actions: ["logs:CreateLogGroup"], resources: logs.map(group => `${group}:*`),
  }));
  build.addToPolicy(new PolicyStatement({
    actions: ["amplifygen3:StartCacheRevalidation", "amplifygen3:ResetCache"],
    resources: [`${target}/deployment/*`],
  }));
  return build;
}
const build = buildRole("PreviewBuild", "preview");
const production = buildRole("ProductionBuild", "production");
new CfnOutput(stack, "ProductionBuildRole", { value: production.roleArn });
new CfnOutput(stack, "PreviewBuildRole", { value: build.roleArn });
new CfnOutput(stack, "PreviewDeployRole", { value: deployer.roleArn });
