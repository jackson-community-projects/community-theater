import { expect, it } from "vitest";
import { getEventArtworkUrl } from "@/lib/event-artwork";

it.each([
  ["/poster.png", "/poster.png"],
  [" /event art.jpg ", "/event%20art.jpg"],
  ["http://example.invalid/poster.png", "http://example.invalid/poster.png"],
  [
    "https://example.invalid/poster.png?X-Amz-Signature=fixture%2Bvalue",
    "https://example.invalid/poster.png?X-Amz-Signature=fixture%2Bvalue",
  ],
])("preserves valid event artwork URLs (%s)", (input, expected) => {
  expect(getEventArtworkUrl(input)).toBe(expected);
});

it.each([
  null,
  "",
  "poster.png",
  "https://",
  "ftp://example.invalid/poster.png",
  "mailto:staff@example.invalid",
  "//example.invalid/poster.png",
  "/\\example.invalid/poster.png",
  "/art/..//example.invalid/poster.png",
  "https://sample-user@example.invalid/poster.png",
])("rejects unsupported artwork input (%s)", (input) => {
  expect(getEventArtworkUrl(input)).toBeNull();
});
