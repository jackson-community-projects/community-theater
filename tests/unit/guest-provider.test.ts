import { expect, it, vi } from "vitest";
import { forGuestRender } from "@/lib/auth/guest-provider";

const guest = { authenticated: false, authConfig: undefined } as const;

it("shares parallel guest lookups only for the current render", async () => {
  const get = vi.fn(async () => undefined);
  const source = { getCredentialsAndIdentityId: get, clearCredentialsAndIdentityId: vi.fn() };
  const render = forGuestRender(source);
  await Promise.all(Array.from({ length: 20 }, () => render.getCredentialsAndIdentityId(guest)));
  expect(get).toHaveBeenCalledTimes(1);
  await forGuestRender(source).getCredentialsAndIdentityId(guest);
  await render.getCredentialsAndIdentityId({ ...guest, forceRefresh: true });
  render.clearCredentialsAndIdentityId();
  await render.getCredentialsAndIdentityId(guest);
  expect(source.clearCredentialsAndIdentityId).toHaveBeenCalledOnce();
  expect(get).toHaveBeenCalledTimes(4);
});

it("retries after a failed lookup and refuses staff sessions", async () => {
  const get = vi.fn(async () => undefined).mockRejectedValueOnce(new Error("throttled"));
  const render = forGuestRender({ getCredentialsAndIdentityId: get, clearCredentialsAndIdentityId: vi.fn() });
  await expect(render.getCredentialsAndIdentityId(guest)).rejects.toThrow("throttled");
  await render.getCredentialsAndIdentityId(guest);
  expect(() => render.getCredentialsAndIdentityId({
    ...guest, authenticated: true, tokens: { accessToken: { payload: {} } },
  })).toThrow("Staff sessions");
  expect(get).toHaveBeenCalledTimes(2);
});
