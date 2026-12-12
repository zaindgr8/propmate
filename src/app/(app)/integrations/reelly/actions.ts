"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { encryptSecret } from "@/server/ai/crypto";
import { ReellyError, testReellyKey } from "@/server/reelly";

export type ReellyKeyState = { error?: string; ok?: string } | undefined;

/** A company connects its own Reelly API key. We check it with Reelly before saving. */
export async function saveReellyKeyAction(_: ReellyKeyState, formData: FormData): Promise<ReellyKeyState> {
  const s = await requireUser();
  if (!canManage(s.user.role)) return { error: "Only owners and managers can connect Reelly." };
  const parsed = z.string().trim().min(20, "That key looks too short. Copy the whole key from Reelly.").max(2000).safeParse(formData.get("apiKey"));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const apiKey = parsed.data;

  let count: number;
  try {
    count = await testReellyKey(apiKey);
  } catch (e) {
    return { error: e instanceof ReellyError ? e.message : "Could not reach Reelly. Try again in a minute." };
  }

  const values = { encrypted: encryptSecret(JSON.stringify({ apiKey })), hint: apiKey.slice(-4), status: "connected", note: `${count} projects`, submittedById: s.user.id, updatedAt: new Date() };
  await db
    .insert(schema.portalCredentials)
    .values({ orgId: s.org.id, portal: "reelly", ...values })
    .onConflictDoUpdate({ target: [schema.portalCredentials.orgId, schema.portalCredentials.portal], set: values });
  revalidatePath("/integrations", "layout");
  revalidatePath("/offplan", "layout");
  return { ok: `Connected. Your Reelly plan shows ${count} off-plan projects.` };
}

export async function removeReellyKeyAction() {
  const s = await requireUser();
  if (!canManage(s.user.role)) return;
  await db.delete(schema.portalCredentials).where(and(eq(schema.portalCredentials.orgId, s.org.id), eq(schema.portalCredentials.portal, "reelly")));
  revalidatePath("/integrations", "layout");
  revalidatePath("/offplan", "layout");
}
