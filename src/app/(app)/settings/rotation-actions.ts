"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { runRotation } from "@/server/leads/rotation";

export type RotationState = { error?: string; ok?: string } | undefined;

const Form = z.object({
  enabled: z.boolean(),
  minutes: z.coerce.number().int().min(5).max(24 * 60),
  mode: z.enum(["circulate", "escalate", "pool"]),
  maxHops: z.coerce.number().int().min(1).max(10),
  fallback: z.enum(["escalate", "pool", "stay"]),
  escalateToId: z.string().uuid().nullable(),
  workHoursOnly: z.boolean(),
  workStart: z.coerce.number().int().min(0).max(23),
  workEnd: z.coerce.number().int().min(1).max(24),
  staleDays: z.coerce.number().int().min(3).max(365).nullable(),
  staleAction: z.enum(["remind", "pool"]),
});

export async function saveRotationAction(_: RotationState, fd: FormData): Promise<RotationState> {
  const session = await requireUser();
  if (!canManage(session.user.role)) return { error: "Only managers can change lead rotation." };
  const stale = String(fd.get("staleDays") ?? "").trim();
  const parsed = Form.safeParse({
    enabled: fd.get("enabled") === "on",
    minutes: fd.get("minutes"),
    mode: fd.get("mode"),
    maxHops: fd.get("maxHops") ?? 3,
    fallback: fd.get("fallback") ?? "pool",
    escalateToId: (fd.get("escalateToId") as string) || null,
    workHoursOnly: fd.get("workHoursOnly") === "on",
    workStart: fd.get("workStart"),
    workEnd: fd.get("workEnd"),
    staleDays: stale ? stale : null,
    staleAction: fd.get("staleAction") ?? "remind",
  });
  if (!parsed.success) return { error: "Check the numbers: the time limit is 5 minutes or more, and old leads 3 days or more." };
  const v = parsed.data;
  if (v.workEnd <= v.workStart) return { error: "Working hours must end after they start." };
  if (v.escalateToId) {
    const [u] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(and(eq(schema.users.id, v.escalateToId), eq(schema.users.orgId, session.org.id), eq(schema.users.isActive, true)));
    if (!u) return { error: "Pick someone from your team to escalate to." };
  }
  const values = { ...v, updatedAt: new Date() };
  await db
    .insert(schema.leadRotation)
    .values({ orgId: session.org.id, ...values })
    .onConflictDoUpdate({ target: schema.leadRotation.orgId, set: values });
  if (v.enabled) await runRotation(db, session.org.id, { force: true });
  revalidatePath("/settings");
  revalidatePath("/leads");
  return { ok: v.enabled ? "Saved. Lead rotation is on." : "Saved. Lead rotation is off." };
}

/** AI first: new WhatsApp and Instagram chats stay with the AI agent until she hands them to an agent. */
export async function saveAiFirstAction(on: boolean, minutes: number): Promise<{ error?: string; ok?: string }> {
  const session = await requireUser();
  if (!canManage(session.user.role)) return { error: "Only owners and managers can change this." };
  const m = z.number().int().min(5).max(24 * 60).safeParse(minutes);
  if (!m.success) return { error: "Pick a time limit." };
  const values = { aiFirst: on, aiMinutes: m.data, updatedAt: new Date() };
  await db.insert(schema.leadRotation).values({ orgId: session.org.id, ...values }).onConflictDoUpdate({ target: schema.leadRotation.orgId, set: values });
  revalidatePath("/settings");
  return { ok: on ? "AI first is on." : "AI first is off. New chats go straight to your agents." };
}
