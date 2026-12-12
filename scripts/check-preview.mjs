import assert from "node:assert/strict";

const base = "https://preview-cjyh--community-theater.amplify.app";
async function check(path, status = 200) {
  const response = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(20000) });
  assert.equal(response.status, status, path);
  assert.match(response.headers.get("x-robots-tag") ?? "", /noindex/i, path);
  const body = await response.text();
  assert(!body.includes("Support code:"), path);
  if (status === 307) assert.equal(new URL(response.headers.get("location"), base).href, base + "/admin/sign-in");
  console.log(path, status);
  return body;
}
assert.match(await check("/"), /Historic State Theatre/);
assert.match(await check("/admin/sign-in"), /Forgot your password/);
await check("/admin", 307);
await check("/api/tmdb/search?query=test", 403);
assert.match(await check("/robots.txt"), /Disallow: \/\s*$/m);
const sitemap = await check("/sitemap.xml");
for (const path of ["events", "theaters/jackson-theater", "theaters/sherburn-theater"]) {
  assert(sitemap.includes(`<loc>https://historicstate.theater/${path}</loc>`), path);
}
assert(!/localhost|\/admin\/|preview-cjyh/.test(sitemap));
