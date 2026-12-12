"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/server/db";
import { requireUser } from "@/server/auth";
import { claimPoolLead } from "@/server/leads/rotation";

/** Take a lead from the pool. First come, first served. */
export async function claimLeadAction(leadId: string) {
  const { user, org } = await requireUser();
  const ok = await claimPoolLead(db, org.id, leadId, { id: user.id, name: user.name });
  revalidatePath("/leads/pool");
  revalidatePath("/leads");
  if (!ok) redirect("/leads/pool?taken=1");
  redirect(`/leads/${leadId}`);
}
