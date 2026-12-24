import { NextResponse, type NextRequest } from "next/server";
import { requireStaffApiContext } from "@/backend/lib/staff-auth";
import { loadStaffBoardData } from "@/backend/lib/staff-board";

export async function GET(request: NextRequest) {
  const auth = await requireStaffApiContext();
  if (!auth.ok) return auth.response;

  const lite = request.nextUrl.searchParams.get("lite") === "1";
  const data = await loadStaffBoardData(auth.supabase, auth.session, { lite });
  return NextResponse.json(data);
}
