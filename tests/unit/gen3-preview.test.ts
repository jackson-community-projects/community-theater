import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "../../scripts/gen3-preview-proxy";

describe("Gen 3 public preview", () => {
  it.each(["/", "/showtimes", "/theaters/jackson-theater", "/movie/a-film", "/_next/image", "/favicon.ico", "/admin/sign-in", "/admin/account"])(
    "serves %s without indexing", (path) => {
      const response = proxy(new NextRequest(new URL(path, "https://preview.invalid")));
      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(response.headers.get("x-robots-tag")).toContain("noindex");
    },
  );

  it.each([
    "/admin", "/admin/theaters", "/admin/theaters/id-1", "/admin/theaters/id-1/screens",
    "/admin/theaters/id-1/screens/id-2", "/admin/movies", "/admin/movies/id-3",
    "/admin/schedule", "/admin/schedule/new", "/admin/events", "/admin/events/id-4",
    "/admin/concessions",
  ])("passes %s to the protected staff layout", (path) => {
    for (const method of ["GET", "HEAD"]) {
      const request = new NextRequest(new URL(path, "https://preview.invalid"), { method });
      const response = proxy(request);
      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(response.headers.get("x-robots-tag")).toContain("noindex");
    }
  });

  it.each([
    ["POST", "/admin/movies"], ["DELETE", "/admin/events/id-4"], ["GET", "/admin/settings"],
    ["GET", "/admin/theaters/id-1/unknown"], ["GET", "/admin/bootstrap"],
    ["POST", "/"], ["PUT", "/events"], ["POST", "/admin/sign-in"], ["GET", "/admin/sign-up"], ["GET", "/admin/staff"], ["POST", "/admin/account"], ["GET", "/api/tmdb/search"]])(
    "blocks %s %s", (method, path) => {
      const response = proxy(new NextRequest(new URL(path, "https://preview.invalid"), { method }));
      expect(response.status).toBe(404);
      expect(response.headers.get("content-type")).toContain("text/plain");
      expect(response.headers.get("location")).toBeNull();
    },
  );
});
