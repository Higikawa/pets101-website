import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { maskEmail, resolveUserAuthGate } from "@/lib/admin-2fa";
import { createClient } from "@/lib/supabase/server";
import VerifyClient from "./VerifyClient";

async function VerifyAdminLoader() {
  await connection();
  const supabase = await createClient();
  const gate = await resolveUserAuthGate(supabase);

  if (gate.status === "unauthenticated") {
    redirect("/login");
  }

  if (gate.status === "customer") {
    redirect("/account");
  }

  if (gate.status === "admin_verified") {
    redirect("/admin");
  }

  return <VerifyClient maskedEmail={maskEmail(gate.adminEmail)} />;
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
