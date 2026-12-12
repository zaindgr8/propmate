"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { newConnectionToken, newGoogleKey } from "@/server/inbound/receive";

export type ConnState = { error?: string; ok?: boolean } | undefined;

const PATHS = { lead_email: "/integrations/lead-email", webhook: "/integrations/webhooks", google_ads: "/integrations/google-ads" } as const;

async function manager() {
  const s = await requireUser();
  if (!canManage(s.user.role)) throw new Error("Only owners and managers can change integrations.");
  return s;
}

/** One lead email address and one Google Ads connection per company; any number of webhooks. */
export async function createConnectionAction(kind: schema.ConnectionKind, _: ConnState, formData: FormData): Promise<ConnState> {
  const s = await requireUser();
  if (!canManage(s.user.role)) return { error: "Only owners and managers can set this up." };
  if (kind !== "webhook") {
    const [existing] = await db.select({ id: schema.leadConnections.id }).from(schema.leadConnections).where(and(eq(schema.leadConnections.orgId, s.org.id), eq(schema.leadConnections.kind, kind))).limit(1);
    if (existing) return { ok: true };
  }
  const parsed = z
    .object({ name: z.string().trim().max(60).optional(), source: z.enum(schema.leadSourceEnum.enumValues).optional() })
    .safeParse({ name: formData.get("name") || undefined, source: formData.get("source") || undefined });
  if (!parsed.success) return { error: "Check the name and source." };
  const source = kind === "google_ads" ? "google" : kind === "lead_email" ? "email" : (parsed.data.source ?? "website");
  const name = parsed.data.name || (kind === "lead_email" ? "Lead email address" : kind === "google_ads" ? "Google Ads lead forms" : "Webhook");
  await db.insert(schema.leadConnections).values({
    orgId: s.org.id,
    kind,
    name,
    source,
    token: newConnectionToken(kind, s.org.slug),
    secret: kind === "google_ads" ? newGoogleKey() : null,
    createdById: s.user.id,
  });
  revalidatePath(PATHS[kind]);
  revalidatePath("/integrations");
  return { ok: true };
}

export async function toggleConnectionAction(id: string) {
  const s = await manager();
  const [c] = await db.select().from(schema.leadConnections).where(and(eq(schema.leadConnections.id, id), eq(schema.leadConnections.orgId, s.org.id))).limit(1);
  if (!c) return;
  await db.update(schema.leadConnections).set({ active: !c.active }).where(eq(schema.leadConnections.id, c.id));
  revalidatePath(PATHS[c.kind]);
}

export async function deleteConnectionAction(id: string) {
  const s = await manager();
  const [c] = await db.delete(schema.leadConnections).where(and(eq(schema.leadConnections.id, id), eq(schema.leadConnections.orgId, s.org.id))).returning({ kind: schema.leadConnections.kind });
  if (c) {
    revalidatePath(PATHS[c.kind]);
    revalidatePath("/integrations");
  }
}
