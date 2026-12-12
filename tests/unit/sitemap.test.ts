import { afterEach, expect, it, vi } from "vitest";
import sitemap from "@/app/sitemap";
import robots from "@/app/robots";

vi.mock("@/lib/amplify/public-server", () => ({
  listPublicTheatersFromAmplify: async () => ({ data: [
    { slug: "active-venue", status: "active" }, { slug: "closed", status: "inactive" },
  ] }),
  listPublicMoviesFromAmplify: async () => ({ data: [
    { slug: "film", status: "comingSoon" }, { slug: "hidden", status: "draft" },
    { id: "scheduled", slug: "film with spaces", status: "scheduled" },
  ] }),
  listPublicBookingsFromAmplify: async () => ({ data: [
    { status: "published", movieId: "scheduled", runEndsOn: "2099-01-01" },
  ] }),
}));

afterEach(() => vi.unstubAllEnvs());

it("lists only public films, active canonical venues and public pages", async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://historicstate.theater/");
  const urls = (await sitemap()).map(item => item.url);
  expect(urls).toEqual(["/", "/about", "/events", "/showtimes", "/movie/film",
    "/movie/film%20with%20spaces", "/theaters/active-venue"].map(p => "https://historicstate.theater" + p));
  expect(robots().sitemap).toBe("https://historicstate.theater/sitemap.xml");
});

it("keeps the entire preview out of indexing", () => {
  vi.stubEnv("NEXT_PUBLIC_GEN3_STAGE", "preview");
  expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
});
