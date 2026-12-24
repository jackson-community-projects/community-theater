import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const fallbackStorageRegion = "us-east-2";

function getStorageHostname() {
  const bucketName = process.env.NEXT_PUBLIC_STORAGE_BUCKET_NAME?.trim();
  const region = process.env.NEXT_PUBLIC_AWS_REGION?.trim();

  if (!bucketName || !region) {
    return null;
  }

  return `${bucketName}.s3.${region}.amazonaws.com`;
}

const storageHostname = getStorageHostname();
const storageRegion =
  process.env.NEXT_PUBLIC_AWS_REGION?.trim() || fallbackStorageRegion;

const nextConfig: NextConfig = {
  experimental: { authInterrupts: true },
  allowedDevOrigins: ["10.1.1.35"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "image.tmdb.org",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "**.fbcdn.net",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: `**.s3.${storageRegion}.amazonaws.com`,
        pathname: "/**",
      },
      ...(storageHostname
        ? [
            {
              protocol: "https" as const,
              hostname: storageHostname,
              pathname: "/**",
            },
          ]
        : []),
    ],
  },
};

const uploadToSentry = Boolean(
  process.env.NODE_ENV === "production" &&
    process.env.SENTRY_AUTH_TOKEN?.trim() &&
    process.env.SENTRY_ORG?.trim() &&
    process.env.SENTRY_PROJECT?.trim(),
);

export default process.env.NEXT_PUBLIC_SENTRY_DSN?.trim()
  ? withSentryConfig(nextConfig, {
      telemetry: false,
      widenClientFileUpload: true,
      release: { create: uploadToSentry, finalize: uploadToSentry },
      sourcemaps: {
        upload: uploadToSentry,
        injectDebugIds: uploadToSentry,
        delete: true,
      },
      errorHandler() {
        console.warn("Sentry build integration failed. Check releases and source maps in Sentry.");
      },
    })
  : nextConfig;
