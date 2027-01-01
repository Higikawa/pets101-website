"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  ADMIN_2FA_COOKIE_NAME,
  getAdmin2faClearCookieOptions,
} from "@/lib/admin-2fa";
import { createClient } from "@/lib/supabase/server";

export async function clearAdmin2faCookieAction() {
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_2FA_COOKIE_NAME, "", getAdmin2faClearCookieOptions());
}

export async function signOutAction() {
  try {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "global" });
  } catch {
    // Always continue clearing local cookies even if remote revocation times out
  }
  const cookieStore = await cookies();
  for (const cookie of cookieStore.getAll()) {
    if (cookie.name.startsWith("sb-")) {
      cookieStore.delete(cookie.name);
    }
  }
  cookieStore.set(ADMIN_2FA_COOKIE_NAME, "", getAdmin2faClearCookieOptions());
  revalidatePath("/", "layout");
  redirect("/login");
}
