import { NextResponse } from "next/server";
import { requireAdminApiContext } from "@/backend/lib/admin-auth";
import { loadAdminDashboardData } from "@/backend/lib/admin-data";
import { jsonError } from "@/backend/lib/http";

export async function GET() {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const data = await loadAdminDashboardData(auth.supabase, auth.session);
  if (!data) {
    return jsonError("Restaurant not found.", 404);
  }

  return NextResponse.json(data);
}
