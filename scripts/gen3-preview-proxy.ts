import { NextResponse, type NextRequest } from "next/server";

// Copied to proxy.ts only in the isolated Gen 3 preview archive.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const publicRoute = /^\/(?:$|robots\.txt$|sitemap\.xml$|about$|events$|showtimes$|(?:theaters?|movie)\/[\w-]+$|_next\/|.*\.(?:ico|svg|png|jpg|webp|woff2)$)/;
  // Leave staff authentication and group checks to the protected admin layout.
  // Only expose known browsing routes, never arbitrary /admin or API paths.
  const staffRoute = /^\/admin(?:\/(?:sign-in|account|settings|concessions|(?:movies|events|schedule)(?:\/[\w-]+)?|theaters(?:\/[\w-]+(?:\/screens(?:\/[\w-]+)?)?)?))?$/;
  const read = request.method === "GET" || request.method === "HEAD";
  let response: NextResponse;
  const action = request.method === "POST" && request.headers.has("next-action") &&
    request.headers.get("origin") === "https://preview-cjyh--community-theater.amplify.app" &&
    /^\/admin\/(?:movies|schedule|events|settings)(?:\/[\w-]+)?$/.test(pathname);
  if (action || (read && (publicRoute.test(pathname) || staffRoute.test(pathname) || pathname === "/api/tmdb/search"))) {
    response = NextResponse.next();
  } else {
    response = new NextResponse("Not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
