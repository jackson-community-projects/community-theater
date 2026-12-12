import { NextResponse, type NextRequest } from "next/server";

// Copied to proxy.ts only in the isolated Gen 3 preview archive.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const publicRoute = /^\/(?:$|about$|events$|showtimes$|(?:theaters?|movie)\/[\w-]+$|_next\/|.*\.(?:ico|svg|png|jpg|webp|woff2)$)/;
  const allowed = ["GET", "HEAD"].includes(request.method) && publicRoute.test(pathname);
  const response = allowed ? NextResponse.next() : new NextResponse(null, { status: 404 });
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
