"use server";

import { revalidatePath } from "next/cache";

export async function revalidateStoreAndAdmin() {
  revalidatePath("/store");
  revalidatePath("/recommend");
  revalidatePath("/admin");
}
