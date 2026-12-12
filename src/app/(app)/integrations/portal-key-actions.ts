"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/server/db";
import { canManage, requirePlatformAdmin, requireUser } from "@/server/auth";
import { encryptSecret } from "@/server/ai/crypto";
import { notifyDevmate } from "@/server/support";

export type PortalKeyState = { error?: string; ok?: boolean } | undefined;

const key = z.string().trim().min(8, "That key looks too short. Copy the whole key.").max(1000);
const FORMS = {
  property_finder: { feature: "pf_leads", name: "Property Finder", schema: z.object({ apiKey: key, apiSecret: key }) },
  bayut_dubizzle: { feature: "bayut_leads", name: "Bayut / Dubizzle", schema: z.object({ apiToken: key, accountName: z.string().trim().max(120).optional() }) },
} as const;
export type PortalKey = keyof typeof FORMS;

/** A company adds its own portal API credentials. Stored encrypted; Devmate is told to switch it on. */
export async function savePortalKeyAction(portal: PortalKey, _: PortalKeyState, formData: FormData): Promise<PortalKeyState> {
  const s = await requireUser();
  if (!canManage(s.user.role)) return { error: "Only owners and managers can add portal keys." };
  const f = FORMS[portal];
  const parsed = f.schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const main = "apiKey" in parsed.data ? parsed.data.apiKey : parsed.data.apiToken;
  const values = { encrypted: encryptSecret(JSON.stringify(parsed.data)), hint: main.slice(-4), status: "received", note: null, submittedById: s.user.id, updatedAt: new Date() };
  await db
    .insert(schema.portalCredentials)
    .values({ orgId: s.org.id, portal, ...values })
    .onConflictDoUpdate({ target: [schema.portalCredentials.orgId, schema.portalCredentials.portal], set: values });
  await notifyDevmate(s, f.feature, `${f.name} API key added (ending ${main.slice(-4)}). Switch the connection on.`);
  revalidatePath("/integrations", "layout");
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function removePortalKeyAction(portal: PortalKey) {
  const s = await requireUser();
  if (!canManage(s.user.role)) return;
  await db.delete(schema.portalCredentials).where(and(eq(schema.portalCredentials.orgId, s.org.id), eq(schema.portalCredentials.portal, portal)));
  revalidatePath("/integrations", "layout");
}

/** Devmate marks a company's portal key as connected or not working. */
export async function setPortalKeyStatusAction(id: string, status: "connected" | "failed" | "received", formData: FormData) {
  await requirePlatformAdmin();
  const note = String(formData.get("note") ?? "").trim().slice(0, 300) || null;
  await db.update(schema.portalCredentials).set({ status, note, updatedAt: new Date() }).where(eq(schema.portalCredentials.id, id));
  revalidatePath("/admin", "layout");
  revalidatePath("/integrations", "layout");
}
