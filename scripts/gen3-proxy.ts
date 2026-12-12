import { NextResponse, type NextRequest } from "next/server";

// Installed only in native Gen 3 builds. Public preview shares the live catalog.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (process.env.NEXT_PUBLIC_GEN3_STAGE === "production") {
    // The independent directory provisions staff by invitation.
    if (/^\/admin\/(bootstrap|sign-up)(\/|$)/.test(pathname)) {
      return new NextResponse("Not found", { status: 404 });
    }
    return NextResponse.next();
  }

  const publicRoute = /^\/(?:$|robots\.txt$|sitemap\.xml$|about$|events$|showtimes$|(?:theaters?|movie)\/[\w-]+$|_next\/|.*\.(?:ico|svg|png|jpg|webp|woff2)$)/;
  const read = request.method === "GET" || request.method === "HEAD";
  const staff = /^\/(?:admin|api)(?:\/|$)/i.test(pathname);
  const response = read && !staff && publicRoute.test(pathname)
    ? NextResponse.next()
    : new NextResponse("Not found", { status: 404 });
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
