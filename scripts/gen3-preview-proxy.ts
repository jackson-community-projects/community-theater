import { NextResponse, type NextRequest } from "next/server";

// Copied to proxy.ts only in the isolated Gen 3 preview archive.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const publicRoute = /^\/(?:$|about$|events$|showtimes$|(?:theaters?|movie)\/[\w-]+$|_next\/|.*\.(?:ico|svg|png|jpg|webp|woff2)$)/;
  // Leave staff authentication and group checks to the protected admin layout.
  // Only expose known browsing routes, never arbitrary /admin or API paths.
  const staffRoute = /^\/admin(?:\/(?:sign-in|account|concessions|(?:movies|events|schedule)(?:\/[\w-]+)?|theaters(?:\/[\w-]+(?:\/screens(?:\/[\w-]+)?)?)?))?$/;
  const read = request.method === "GET" || request.method === "HEAD";
  let response: NextResponse;
  if (read && (publicRoute.test(pathname) || staffRoute.test(pathname))) {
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
