import { mediaPrefixes, previewBucket } from "../lib/amplify/media.mjs";
export function previewCatalog(config, stack) {
  const outputs = Object.fromEntries(stack.Outputs.map(o => [o.OutputKey, o.OutputValue]));
  if (!stack.StackId.startsWith("arn:aws:cloudformation:us-east-2:704834316561:stack/CommunityTheaterData/") ||
      !["CREATE_COMPLETE", "UPDATE_COMPLETE"].includes(stack.StackStatus) ||
      !stack.EnableTerminationProtection ||
      outputs.CatalogId !== "pb6x3euqfbd6na5kdresftbfqq" ||
      outputs.CatalogUrl !== "https://6fn3fib6cjcjtoestaiegwlgjm.appsync-api.us-east-2.amazonaws.com/graphql" ||
      outputs.GuestPool !== "us-east-2:dfa99727-f92b-4fe0-a3b3-43c2083ca639" ||
      config.auth?.user_pool_id !== "us-east-2_EA1Ggi1zV" ||
      outputs.MediaBucket !== previewBucket || !config.data?.model_introspection || config.data.api_key) {
    throw new Error("Unexpected client configuration or stack. Refusing preview deployment.");
  }
  return {
    version: config.version,
    auth: { ...config.auth, identity_pool_id: outputs.GuestPool },
    data: { ...config.data, url: outputs.CatalogUrl },
    storage: {
      aws_region: "us-east-2",
      bucket_name: outputs.MediaBucket,
      buckets: [{
        name: "theaterMedia",
        aws_region: "us-east-2",
        bucket_name: outputs.MediaBucket,
        paths: Object.fromEntries(mediaPrefixes.map(prefix => [`${prefix}/*`, { guest: ["get"] }])),
      }],
    },
  };
}
