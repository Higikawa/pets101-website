"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_2FA_COOKIE_NAME } from "@/lib/admin-2fa";

export async function signOutAction() {
  const cookieStore = await cookies();
  for (const cookie of cookieStore.getAll()) {
    if (cookie.name.startsWith("sb-")) {
      cookieStore.delete(cookie.name);
    }
  }
  cookieStore.delete(ADMIN_2FA_COOKIE_NAME);
  revalidatePath("/", "layout");
  redirect("/login");
}
