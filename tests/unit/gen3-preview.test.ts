import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "../../scripts/gen3-preview-proxy";

describe("Gen 3 public preview", () => {
  it.each(["/", "/showtimes", "/theaters/jackson-theater", "/movie/a-film", "/_next/image", "/favicon.ico"])(
    "serves %s without indexing", (path) => {
      const response = proxy(new NextRequest(new URL(path, "https://preview.invalid")));
      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(response.headers.get("x-robots-tag")).toContain("noindex");
    },
  );

  it.each([["POST", "/"], ["PUT", "/events"], ["GET", "/admin/sign-in"], ["GET", "/api/tmdb/search"]])(
    "blocks %s %s", (method, path) => {
      expect(proxy(new NextRequest(new URL(path, "https://preview.invalid"), { method })).status).toBe(404);
    },
  );
});
