import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApiContext } from "@/backend/lib/admin-auth";
import { loadAdminDashboardData } from "@/backend/lib/admin-data";
import { jsonError } from "@/backend/lib/http";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const lite = request.nextUrl.searchParams.get("lite") === "1";
  const data = await loadAdminDashboardData(auth.supabase, auth.session, {
    lite,
  });
  if (!data) {
    return jsonError("Restaurant not found.", 404);
  }

  return NextResponse.json(data);
}
