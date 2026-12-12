import { expect, it } from "vitest";
import { previewCatalog } from "../../scripts/preview-catalog.mjs";
import { isCopiedMedia, originalBucket, previewBucket } from "../../lib/amplify/media.mjs";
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
    { OutputKey: "MediaBucket", OutputValue: previewBucket },
  ],
};

it("uses standalone storage, API and guest identities while preserving staff accounts", () => {
  const preview = previewCatalog(config, stack);
  expect(preview.data.url).toBe(stack.Outputs[1].OutputValue);
  expect(preview.auth.identity_pool_id).toBe(stack.Outputs[2].OutputValue);
  expect(preview.auth.user_pool_id).toBe(config.auth.user_pool_id);
  expect(preview.storage.bucket_name).toBe(previewBucket);
  expect(preview.storage.buckets[0].bucket_name).toBe(previewBucket);
  expect(preview.storage.buckets[0].paths["venue-items/*"]).toEqual({ guest: ["get"] });
  expect(config.data.url).toBe("https://mock.invalid/graphql");
});

it("stops instead of falling back when the catalog stack is unavailable or changed", () => {
  for (const change of [
    { StackStatus: "CREATE_IN_PROGRESS" },
    { EnableTerminationProtection: false },
    { Outputs: [] },
    { Outputs: stack.Outputs.slice(0, 3) },
    { Outputs: stack.Outputs.map(o => o.OutputKey === "MediaBucket" ? { ...o, OutputValue: originalBucket } : o) },
    { StackId: "wrong-account" },
    { Outputs: stack.Outputs.map(o => o.OutputKey === "CatalogUrl" ? { ...o, OutputValue: config.data.url } : o) },
  ]) {
    expect(() => previewCatalog(config, { ...stack, ...change })).toThrow();
  }
});

it("recognizes original media only in the copied bucket and approved prefixes", () => {
  const host = `https://${originalBucket}.s3.us-east-2.amazonaws.com`;
  const image = new URL(`${host}/theaters/a%20photo.jpg`);
  expect(isCopiedMedia(image, previewBucket)).toBe(true);
  expect(isCopiedMedia(image, "sandbox")).toBe(false);
  expect(isCopiedMedia(new URL(`${host}/admin/a.jpg`), previewBucket)).toBe(false);
  expect(isCopiedMedia(new URL(`${host}.example.org/theaters/a.jpg`), previewBucket)).toBe(false);
});
