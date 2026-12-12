import { expect, it } from "vitest";
import { previewCatalog } from "../../scripts/preview-catalog.mjs";
import fixture from "../fixtures/amplify-outputs.json";

const config = {
  ...fixture,
  auth: { ...fixture.auth, user_pool_id: "us-east-2_EA1Ggi1zV" },
};
const stack = {
  StackId: "arn:aws:cloudformation:us-east-2:704834316561:stack/CommunityTheaterData/test",
  StackStatus: "CREATE_COMPLETE",
  EnableTerminationProtection: true,
  Outputs: [
    { OutputKey: "CatalogId", OutputValue: "pb6x3euqfbd6na5kdresftbfqq" },
    { OutputKey: "CatalogUrl", OutputValue: "https://6fn3fib6cjcjtoestaiegwlgjm.appsync-api.us-east-2.amazonaws.com/graphql" },
    { OutputKey: "GuestPool", OutputValue: "us-east-2:dfa99727-f92b-4fe0-a3b3-43c2083ca639" },
  ],
};

it("replaces the live API and guest pool without modifying staff or media settings", () => {
  const preview = previewCatalog(config, stack);
  expect(preview.data.url).toBe(stack.Outputs[1].OutputValue);
  expect(preview.auth.identity_pool_id).toBe(stack.Outputs[2].OutputValue);
  expect(preview.auth.user_pool_id).toBe(config.auth.user_pool_id);
  expect(preview.storage).toEqual(config.storage);
  expect(config.data.url).toBe("https://mock.invalid/graphql");
});

it("stops instead of falling back when the catalog stack is unavailable or changed", () => {
  for (const change of [
    { StackStatus: "CREATE_IN_PROGRESS" },
    { EnableTerminationProtection: false },
    { Outputs: [] },
    { StackId: "wrong-account" },
    { Outputs: stack.Outputs.map(o => o.OutputKey === "CatalogUrl" ? { ...o, OutputValue: config.data.url } : o) },
  ]) {
    expect(() => previewCatalog(config, { ...stack, ...change })).toThrow();
  }
});
