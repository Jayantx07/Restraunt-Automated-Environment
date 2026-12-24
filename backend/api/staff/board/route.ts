import { NextResponse } from "next/server";
import { requireStaffApiContext } from "@/backend/lib/staff-auth";
import { loadStaffBoardData } from "@/backend/lib/staff-board";

export async function GET() {
  const auth = await requireStaffApiContext();
  if (!auth.ok) return auth.response;

  const data = await loadStaffBoardData(auth.supabase, auth.session);
  return NextResponse.json(data);
}
