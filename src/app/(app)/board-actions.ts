"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, isNotNull, notInArray, notLike } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { boardStages, columnOf, CRM_BASES, ENGAGE_BASES, TONES, type BoardKind, type Stage } from "@/lib/boards";

const StageIn = z.object({
  key: z.string().regex(/^(c_[a-z0-9]{2,12}|[a-z_]{2,20})$/),
  label: z.string().trim().min(1, "Give every column a name").max(40),
  base: z.string().max(20),
  tone: z.enum(TONES),
  hidden: z.boolean().optional(),
});

/** Save a company's lead board (CRM) or pipeline (Engage) columns. Owners and managers only. */
export async function saveBoardAction(kind: BoardKind, stages: Stage[]): Promise<{ ok?: string; error?: string }> {
  const session = await requireUser();
  if (!canManage(session.user.role)) return { error: "Only owners and managers can change the board." };
  const parsed = z.array(StageIn).min(1).max(20).safeParse(stages);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the columns and try again." };
  const bases: readonly string[] = kind === "crm" ? CRM_BASES : ENGAGE_BASES;
  if (parsed.data.some((s) => !bases.includes(s.key) && !bases.includes(s.base))) return { error: "Each new column needs a stage it counts as." };

  const clean = boardStages({ [kind]: parsed.data }, kind);
  const current = (session.org.boards ?? {}) as schema.Organization["boards"];
  await db.update(schema.organizations).set({ boards: { ...current, [kind]: clean } }).where(eq(schema.organizations.id, session.org.id));

  // Leads in a column that was removed go back to their status's own column.
  if (kind === "crm") {
    const keep = clean.filter((s) => s.key !== s.base).map((s) => s.key);
    await db
      .update(schema.leads)
      .set({ stage: null })
      .where(and(eq(schema.leads.orgId, session.org.id), isNotNull(schema.leads.stage), notLike(schema.leads.stage, "e:%"), keep.length ? notInArray(schema.leads.stage, keep) : undefined));
    revalidatePath("/leads");
  } else {
    revalidatePath("/whatsapp/pipeline");
  }
  return { ok: "Board saved." };
}

/** How many leads sit in each column, so the editor can warn before hiding or removing one. */
export async function boardCountsAction(): Promise<Record<string, number>> {
  const session = await requireUser();
  const rows = await db
    .select({ status: schema.leads.status, stage: schema.leads.stage, n: count() })
    .from(schema.leads)
    .where(eq(schema.leads.orgId, session.org.id))
    .groupBy(schema.leads.status, schema.leads.stage);
  const stages = boardStages(session.org.boards, "crm");
  const out: Record<string, number> = {};
  for (const r of rows) {
    const k = columnOf(stages, r.status, r.stage);
    out[k] = (out[k] ?? 0) + r.n;
  }
  return out;
}
