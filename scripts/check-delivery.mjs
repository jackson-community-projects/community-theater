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
assert.equal(policies.length, 2);
for (const policy of policies) {
  for (const statement of policy.Properties.PolicyDocument.Statement) {
    const actions = [statement.Action].flat();
    const targets = [statement.Resource].flat();
    assert(!actions.some(a => /\*|iam:|sts:|Delete|Update|PassRole/.test(a)));
    assert(!targets.some(r => r.includes("/production")));
    if (targets.includes("*")) {
      assert.deepEqual(actions, ["amplifygen3:CreateSourceUpload"]);
      assert.equal(statement.Condition.StringEquals["aws:RequestedRegion"], "us-east-2");
    }
    if (actions.includes("amplifygen3:CreateDeployment")) {
      assert.deepEqual(targets, [app + "/environment/preview"]);
    }
  }
}
