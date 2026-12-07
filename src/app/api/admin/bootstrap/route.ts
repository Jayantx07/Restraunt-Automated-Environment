import { NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/admin-auth";
import { loadAdminDashboardData } from "@/lib/admin-data";
import { jsonError } from "@/lib/http";

export async function GET() {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const data = await loadAdminDashboardData(auth.supabase, auth.session);
  if (!data) {
    return jsonError("Restaurant not found.", 404);
  }

  return NextResponse.json(data);
}
