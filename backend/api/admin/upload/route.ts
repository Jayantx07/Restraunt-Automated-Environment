import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApiContext } from "@/backend/lib/admin-auth";
import { jsonError } from "@/backend/lib/http";

const MAX_BYTES = 1_500_000; // 1.5 MB
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError("Expected multipart form data.", 400);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return jsonError("Missing image file.", 400);
  }

  if (!ALLOWED_TYPES.has(file.type)) {
    return jsonError("Only JPEG, PNG, WebP, or GIF images are allowed.", 400);
  }

  if (file.size > MAX_BYTES) {
    return jsonError("Image must be 1.5 MB or smaller.", 400);
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const ext = file.type.split("/")[1] || "jpg";
  const path = `${auth.session.restaurantId}/${crypto.randomUUID()}.${ext}`;

  // Try uploading to Supabase Storage bucket 'menu-photos' if configured
  const { error: uploadErr } = await auth.supabase.storage
    .from("menu-photos")
    .upload(path, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (!uploadErr) {
    const { data: publicUrlData } = auth.supabase.storage
      .from("menu-photos")
      .getPublicUrl(path);
    if (publicUrlData?.publicUrl) {
      return NextResponse.json({ url: publicUrlData.publicUrl });
    }
  }

  // Fallback: inline base64 data URL so photo upload works without manual bucket setup
  const dataUrl = `data:${file.type};base64,${buffer.toString("base64")}`;
  return NextResponse.json({ url: dataUrl });
}
