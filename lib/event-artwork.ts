export const EVENT_ARTWORK_PLACEHOLDER = "/next.svg";

const localOrigin = "https://artwork.invalid";

export function getEventArtworkUrl(image?: string | null) {
  const value = image?.trim();
  if (!value) return null;

  const isSitePath = value.startsWith("/") && !value.startsWith("//");
  if (!isSitePath && !/^https?:\/\//i.test(value)) return null;

  try {
    const url = new URL(value, localOrigin);
    if (url.username || url.password) return null;

    if (isSitePath) {
      if (url.origin !== localOrigin || url.pathname.startsWith("//")) return null;
      return url.pathname + url.search + url.hash;
    }

    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch {
    return null;
  }
  return null;
}
