import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "../../scripts/gen3-proxy";

afterEach(() => vi.unstubAllEnvs());

describe("Gen 3 public preview", () => {
  it.each(["/", "/robots.txt", "/sitemap.xml", "/showtimes", "/theaters/jackson-theater", "/movie/a-film", "/_next/image", "/favicon.ico"])(
    "serves %s without indexing", (path) => {
      const response = proxy(new NextRequest(new URL(path, "https://preview.invalid")));
      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(response.headers.get("x-robots-tag")).toContain("noindex");
    },
  );

  it.each([
    "/admin", "/admin/sign-in", "/admin/account", "/admin/logo.svg", "/admin/theaters", "/admin/theaters/id-1", "/admin/theaters/id-1/screens",
    "/admin/theaters/id-1/screens/id-2", "/admin/movies", "/admin/movies/id-3",
    "/admin/schedule", "/admin/schedule/new", "/admin/events", "/admin/events/id-4",
    "/admin/concessions", "/admin/settings", "/api/tmdb/search",
  ])("blocks staff route %s", (path) => {
    for (const method of ["GET", "HEAD"]) {
      const request = new NextRequest(new URL(path, "https://preview.invalid"), { method });
      const response = proxy(request);
      expect(response.status).toBe(404);
      expect(response.headers.get("x-robots-tag")).toContain("noindex");
    }
  });

  it.each([
    ["POST", "/admin/movies"], ["DELETE", "/admin/events/id-4"], ["GET", "/admin/settings/other"],
    ["GET", "/admin/theaters/id-1/unknown"], ["GET", "/admin/bootstrap"],
    ["POST", "/"], ["PUT", "/events"], ["POST", "/admin/sign-in"], ["GET", "/admin/sign-up"], ["GET", "/admin/staff"], ["POST", "/admin/account"], ["GET", "/api/e2e/mock"]])(
    "blocks %s %s", (method, path) => {
      const response = proxy(new NextRequest(new URL(path, "https://preview.invalid"), { method }));
      expect(response.status).toBe(404);
      expect(response.headers.get("content-type")).toContain("text/plain");
      expect(response.headers.get("location")).toBeNull();
    },
  );

  it("rejects even same-origin server actions", () => {
    const origin = "https://preview-cjyh--community-theater.amplify.app";
    const request = new NextRequest(origin + "/admin/events", {
      method: "POST", headers: { origin, "next-action": "test" },
    });
    expect(proxy(request).status).toBe(404);
  });
});

it("keeps staff access and public indexing on production with closed signup", () => {
  vi.stubEnv("NEXT_PUBLIC_GEN3_STAGE", "production");
  const visit = (path: string) => proxy(new NextRequest("https://historicstate.theater" + path));
  for (const path of ["/", "/admin", "/admin/sign-in", "/admin/settings", "/api/tmdb/search"]) {
    const response = visit(path);
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("x-robots-tag")).toBeNull();
  }
  expect(visit("/admin/bootstrap").status).toBe(404);
  expect(visit("/admin/sign-up").status).toBe(404);
});
