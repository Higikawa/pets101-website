import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  ADMIN_2FA_COOKIE_NAME,
  getVerifiedAdminSessionId,
  maskEmail,
  verifyAdmin2faCookie,
} from "@/lib/admin-2fa";
import { createClient } from "@/lib/supabase/server";
import VerifyClient from "./VerifyClient";

async function VerifyAdminLoader() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: adminRow } = await supabase
    .from("admins")
    .select("user_id, email")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!adminRow) {
    redirect("/account");
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_2FA_COOKIE_NAME)?.value;
  const sessionId = await getVerifiedAdminSessionId(supabase);
  if (verifyAdmin2faCookie(token, user.id, sessionId)) {
    redirect("/admin");
  }

  const email = (adminRow.email ?? user.email ?? "").trim();
  return <VerifyClient maskedEmail={maskEmail(email)} />;
}

export default function AdminVerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-[calc(100vh-14rem)] max-w-md items-center justify-center px-4 py-12 text-sm text-stone-ink">
          Preparing admin verification...
        </div>
      }
    >
      <VerifyAdminLoader />
    </Suspense>
  );
}
