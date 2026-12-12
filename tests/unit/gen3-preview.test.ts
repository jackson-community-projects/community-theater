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

  it.each(["GET", "HEAD"])("redirects %s sign-in to the live login only", (method) => {
    const response = proxy(new NextRequest("https://preview.invalid/admin/sign-in?next=/admin", { method }));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://historicstate.theater/admin/sign-in");
  });

  it.each([["POST", "/"], ["PUT", "/events"], ["POST", "/admin/sign-in"], ["GET", "/admin"], ["GET", "/api/tmdb/search"]])(
    "blocks %s %s", (method, path) => {
      const response = proxy(new NextRequest(new URL(path, "https://preview.invalid"), { method }));
      expect(response.status).toBe(404);
      expect(response.headers.get("content-type")).toContain("text/plain");
      expect(response.headers.get("location")).toBeNull();
    },
  );
});
