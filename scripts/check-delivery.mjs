import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const file = "cdk.out/preview-delivery/CommunityTheaterDelivery.template.json";
const resources = Object.values(JSON.parse(readFileSync(file, "utf8")).Resources);
const github = resources.find(r => r.Properties?.RoleName === "CommunityTheaterGitHubPreview");
const [trust] = github.Properties.AssumeRolePolicyDocument.Statement;
assert.equal(github.Properties.AssumeRolePolicyDocument.Statement.length, 1);
assert.equal(trust.Action, "sts:AssumeRoleWithWebIdentity");
assert.deepEqual(trust.Condition.StringEquals, {
  "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
  "token.actions.githubusercontent.com:sub": "repo:jackson-community-projects/community-theater:ref:refs/heads/main",
});
const app = "arn:aws:amplifygen3:us-east-2:704834316561:app/community-theater";
const policies = resources.filter(r => r.Type === "AWS::IAM::Policy");
assert.equal(policies.length, 3);
const production = resources.find(r => r.Properties?.RoleName === "CommunityTheaterProductionBuild");
const productionArn = app + "/environment/production";
assert.deepEqual(production.Properties.AssumeRolePolicyDocument.Statement[0].Condition.StringEquals, {
  "aws:SourceAccount": "704834316561", "aws:SourceArn": productionArn,
});
for (const policy of policies) {
  const isProduction = policy.Properties.Roles.some(role => role.Ref.startsWith("ProductionBuild"));
  for (const statement of policy.Properties.PolicyDocument.Statement) {
    const actions = [statement.Action].flat();
    const targets = [statement.Resource].flat();
    assert(!actions.some(a => /\*|iam:|sts:|Delete|Update|PassRole/.test(a)));
    if (isProduction) {
      assert(actions.every(a => ["logs:CreateLogStream", "logs:PutLogEvents", "logs:CreateLogGroup",
        "amplifygen3:StartCacheRevalidation", "amplifygen3:ResetCache"].includes(a)));
      assert(targets.every(r => r === productionArn + "/deployment/*" ||
        ["build", "production/runtime-logs.local"].some(path =>
          ["*", "log-stream:*"].some(end =>
            r === `arn:aws:logs:us-east-2:704834316561:log-group:/aws/amplifygen3/community-theater/${path}:${end}`))));
    } else {
      assert(!targets.some(r => r.includes("/production")));
    }
    if (targets.includes("*")) {
      assert.deepEqual(actions, ["amplifygen3:CreateSourceUpload"]);
      assert.equal(statement.Condition.StringEquals["aws:RequestedRegion"], "us-east-2");
    }
    if (actions.includes("amplifygen3:CreateDeployment")) {
      assert.deepEqual(targets, [app + "/environment/preview"]);
    }
  }
}
