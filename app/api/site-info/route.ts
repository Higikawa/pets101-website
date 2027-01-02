import { connection, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_SITE_INFO_SECTIONS } from "@/lib/site-info";

export async function GET() {
  await connection();
  try {
    const adminSupabase = createAdminClient();
    const { data, error } = await adminSupabase
      .from("site_info_sections")
      .select("key, title, is_visible, sort_order")
      .order("sort_order", { ascending: true });

    if (error || !data || data.length === 0) {
      return NextResponse.json({
        ok: true,
        sections: DEFAULT_SITE_INFO_SECTIONS.map((s) => ({
          key: s.key,
          title: s.title,
          is_visible: s.is_visible,
          sort_order: s.sort_order,
        })),
      });
    }

    return NextResponse.json({ ok: true, sections: data });
  } catch (err) {
    console.error("Error in GET /api/site-info:", err);
    return NextResponse.json({
      ok: true,
      sections: DEFAULT_SITE_INFO_SECTIONS.map((s) => ({
        key: s.key,
        title: s.title,
        is_visible: s.is_visible,
        sort_order: s.sort_order,
      })),
    });
  }
}
