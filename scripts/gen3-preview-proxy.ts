import { NextResponse, type NextRequest } from "next/server";

// Copied to proxy.ts only in the isolated Gen 3 preview archive.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const publicRoute = /^\/(?:$|about$|events$|showtimes$|(?:theaters?|movie)\/[\w-]+$|_next\/|.*\.(?:ico|svg|png|jpg|webp|woff2)$)/;
  const read = request.method === "GET" || request.method === "HEAD";
  let response: NextResponse;
  if (read && pathname === "/admin") {
    response = NextResponse.redirect(new URL("/admin/account", request.url));
  } else if (read && (publicRoute.test(pathname) || pathname === "/admin/sign-in" || pathname === "/admin/account")) {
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
