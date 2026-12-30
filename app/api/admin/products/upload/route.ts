import { NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET_NAME = "product-images";
const ALLOWED_TYPES = new Set([
  "image/webp",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/gif",
]);

export async function POST(req: Request) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const formData = await req.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json(
        { error: "Invalid multipart form data." },
        { status: 400 }
      );
    }
    const file = formData.get("file");

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "No image file provided." },
        { status: 400 }
      );
    }

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Image must be 5 MB or smaller." },
        { status: 400 }
      );
    }

    const rawType = (file.type || "").toLowerCase().trim();
    if (!ALLOWED_TYPES.has(rawType)) {
      return NextResponse.json(
        { error: "Only JPG, PNG, WebP, and GIF images are allowed." },
        { status: 400 }
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const hasMagic = (sig: number[], offset = 0) =>
      bytes.length >= offset + sig.length &&
      sig.every((b, idx) => bytes[offset + idx] === b);
    const isJpeg = hasMagic([0xff, 0xd8, 0xff]);
    const isPng = hasMagic([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const isGif =
      hasMagic([0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
      hasMagic([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
    const isWebp =
      hasMagic([0x52, 0x49, 0x46, 0x46]) &&
      hasMagic([0x57, 0x45, 0x42, 0x50], 8);

    if (!isJpeg && !isPng && !isGif && !isWebp) {
      return NextResponse.json(
        { error: "Uploaded file is not a valid JPG, PNG, WebP, or GIF image." },
        { status: 400 }
      );
    }

    const contentType = isPng
      ? "image/png"
      : isGif
        ? "image/gif"
        : isJpeg
          ? "image/jpeg"
          : "image/webp";
    const ext =
      contentType === "image/png"
        ? "png"
        : contentType === "image/gif"
          ? "gif"
          : contentType === "image/jpeg"
            ? "jpg"
            : "webp";
    const safeBase = file.name
      .replace(/\.[^/.]+$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
    const filePath = `products/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safeBase || "item"}.${ext}`;

    const adminSupabase = createAdminClient();
    const { error: uploadError } = await adminSupabase.storage
      .from(BUCKET_NAME)
      .upload(filePath, bytes, {
        cacheControl: "31536000",
        contentType,
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json(
        { error: uploadError.message },
        { status: 400 }
      );
    }

    const { data: urlData } = adminSupabase.storage
      .from(BUCKET_NAME)
      .getPublicUrl(filePath);

    return NextResponse.json({
      ok: true,
      publicUrl: urlData.publicUrl,
      size: file.size,
    });
  } catch (err) {
    console.error("Error in POST /api/admin/products/upload:", err);
    return NextResponse.json(
      { error: "Unexpected error uploading image." },
      { status: 500 }
    );
  }
}
