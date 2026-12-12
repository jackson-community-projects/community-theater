// Existing catalog records contain absolute S3 URLs. Accept only this exact
// source-to-destination pair and always sign the key in the configured bucket.
export const originalBucket = "amplify-d6rxi2tgca4uk-mai-theatermediabucketf0b1a2-inee7kghiv96";
export const previewBucket = "communitytheaterdata-theatermediaf39d52a7-ncriiltnftaw";
export const mediaPrefixes = ["posters", "backdrops", "trailers", "theaters", "events", "venue-items"];

export function isCopiedMedia(url, bucket) {
  return bucket === previewBucket &&
    url.origin === `https://${originalBucket}.s3.us-east-2.amazonaws.com` &&
    mediaPrefixes.some(prefix => url.pathname.startsWith(`/${prefix}/`));
}
