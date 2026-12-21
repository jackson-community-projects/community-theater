import { expect, test } from "@playwright/test";

for (const path of ["/admin/bootstrap", "/admin/sign-up"]) {
  test(`retired registration route ${path} stays unavailable without the hosting proxy`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(404);
  });
}
