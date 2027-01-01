import { NextResponse } from "next/server";
import { matchCombinationForAnswers } from "@/lib/recommendations-server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as {
      answers?: unknown;
    } | null;

    if (!body?.answers || typeof body.answers !== "object") {
      return NextResponse.json(
        { error: "Answers are required." },
        { status: 400 }
      );
    }

    const cleanAnswers: Record<string, string> = {};
    for (const [qid, oid] of Object.entries(
      body.answers as Record<string, unknown>
    )) {
      if (typeof oid === "string" && qid.trim() && oid.trim()) {
        cleanAnswers[qid.trim()] = oid.trim();
      }
    }

    const adminSupabase = createAdminClient();
    const match = await matchCombinationForAnswers(adminSupabase, cleanAnswers);

    return NextResponse.json({
      ok: true,
      schemaReady: match.schemaReady,
      matched: Boolean(match.combinationId),
      combinationId: match.combinationId,
      version: match.version,
      hydrated: match.hydrated,
    });
  } catch (err) {
    console.error("Error in POST /api/recommendations/match:", err);
    return NextResponse.json(
      { error: "Unable to match recommendations." },
      { status: 500 }
    );
  }
}
