import { getStaffSession } from "@/lib/auth/server";
import { handleTmdbSearchRequest } from "@/lib/server/tmdb-search-route";

export async function GET(request: Request) {
  const session = await getStaffSession();
  if (!session.isAuthenticated || !session.isAdmin) {
    return Response.json({ error: "Staff access required" }, { status: 403 });
  }
  return handleTmdbSearchRequest(request);
}
