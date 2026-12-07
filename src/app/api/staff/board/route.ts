import { NextResponse } from "next/server";
import { requireStaffApiContext } from "@/lib/staff-auth";
import { loadStaffBoardData } from "@/lib/staff-board";

export async function GET() {
  const auth = await requireStaffApiContext();
  if (!auth.ok) return auth.response;

  const data = await loadStaffBoardData(auth.supabase, auth.session);
  return NextResponse.json(data);
}
