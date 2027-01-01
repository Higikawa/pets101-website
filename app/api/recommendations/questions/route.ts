import { connection, NextResponse } from "next/server";
import { loadActiveDynamicQuestions } from "@/lib/recommendations-server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  await connection();
  try {
    const adminSupabase = createAdminClient();
    const { questions, schemaReady } =
      await loadActiveDynamicQuestions(adminSupabase);
    return NextResponse.json({ ok: true, schemaReady, questions });
  } catch (err) {
    console.error("Error in GET /api/recommendations/questions:", err);
    return NextResponse.json(
      { error: "Unable to load recommendation questions." },
      { status: 500 }
    );
  }
}
