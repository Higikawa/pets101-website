import { revalidatePath } from "next/cache";
import { connection, NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import {
  DEFAULT_SITE_INFO_SECTIONS,
  isValidSiteInfoKey,
  type SiteInfoSection,
} from "@/lib/site-info";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  await connection();
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const adminSupabase = createAdminClient();
    const { data, error } = await adminSupabase
      .from("site_info_sections")
      .select("key, title, content, is_visible, sort_order, updated_at")
      .order("sort_order", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const rowMap = new Map(
      ((data ?? []) as SiteInfoSection[]).map((row) => [row.key, row])
    );

    const sections: SiteInfoSection[] = DEFAULT_SITE_INFO_SECTIONS.map(
      (def) => rowMap.get(def.key) ?? def
    );

    return NextResponse.json({ ok: true, sections });
  } catch (err) {
    console.error("Error in GET /api/admin/about:", err);
    return NextResponse.json(
      { error: "Unable to load About Us sections." },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const body = (await req.json().catch(() => null)) as {
      sections?: unknown;
    } | null;

    if (!Array.isArray(body?.sections) || body.sections.length === 0) {
      return NextResponse.json(
        { error: "Provide at least one section to save." },
        { status: 400 }
      );
    }

    const defaultSortMap = new Map(
      DEFAULT_SITE_INFO_SECTIONS.map((s) => [s.key, s.sort_order])
    );
    const defaultTitleMap = new Map(
      DEFAULT_SITE_INFO_SECTIONS.map((s) => [s.key, s.title])
    );

    const upsertRows: {
      key: string;
      title: string;
      content: string;
      is_visible: boolean;
      sort_order: number;
    }[] = [];

    for (const raw of body.sections) {
      if (!raw || typeof raw !== "object") continue;
      const entry = raw as {
        key?: unknown;
        title?: unknown;
        content?: unknown;
        is_visible?: unknown;
      };
      const key = typeof entry.key === "string" ? entry.key.trim() : "";
      if (!isValidSiteInfoKey(key)) {
        return NextResponse.json(
          { error: `Unknown section key "${key}".` },
          { status: 400 }
        );
      }
      const rawTitle =
        typeof entry.title === "string" ? entry.title.trim() : "";
      const title = rawTitle || defaultTitleMap.get(key) || key;
      const content =
        typeof entry.content === "string" ? entry.content.trim() : "";
      const isVisible =
        typeof entry.is_visible === "boolean" ? entry.is_visible : true;

      upsertRows.push({
        key,
        title,
        content,
        is_visible: isVisible,
        sort_order: defaultSortMap.get(key) ?? 99,
      });
    }

    if (upsertRows.length === 0) {
      return NextResponse.json(
        { error: "No valid sections provided." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const { data, error } = await adminSupabase
      .from("site_info_sections")
      .upsert(upsertRows, { onConflict: "key" })
      .select("key, title, content, is_visible, sort_order, updated_at")
      .order("sort_order", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    revalidatePath("/about");
    revalidatePath("/");
    revalidatePath("/contact");

    return NextResponse.json({
      ok: true,
      sections: (data ?? []) as SiteInfoSection[],
    });
  } catch (err) {
    console.error("Error in PUT /api/admin/about:", err);
    return NextResponse.json(
      { error: "Unexpected error saving About Us content." },
      { status: 500 }
    );
  }
}
