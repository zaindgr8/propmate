"use server";

import { and, desc, eq, inArray, notLike, or, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { leadScope } from "@/server/leads/access";
import { changeStatus } from "@/server/leads/changes";
import { orgHasProduct } from "@/server/products";
import { boardStages, type Stage } from "@/lib/boards";
import { formatBudget, SOURCE_LABELS } from "@/lib/labels";

/** How a CRM stage shows in the Engage pipeline, and back. */
const TO_ENGAGE: Record<schema.LeadStatus, string> = { new: "new", contacted: "new", qualified: "qualified", viewing: "qualified", negotiation: "hot", won: "won", lost: "lost" };
const TO_CRM: Record<string, schema.LeadStatus> = { new: "new", qualified: "qualified", hot: "negotiation", won: "won", lost: "lost" };

export type CrmCard = {
  id: string; name: string; phone: string; source: schema.LeadSource; sourceLabel: string;
  base: string; column: string | null; score: number; wants: string; budget: string; agent: string | null; at: string;
};

/** The pipeline's columns, whether this person may edit them, and the company's CRM leads from every source. */
export async function pipelineSetupAction(): Promise<{ stages: Stage[]; canEdit: boolean; crm: CrmCard[] | null }> {
  const session = await requireUser();
  const stages = boardStages(session.org.boards, "engage");
  const canEdit = canManage(session.user.role) || session.user.isPlatformAdmin;
  if (!orgHasProduct(session.org, "crm")) return { stages, canEdit, crm: null };
  const L = schema.leads;
  const rows = await db
    .select({ lead: L, agent: schema.users.name })
    .from(L)
    .leftJoin(schema.users, eq(schema.users.id, L.assignedToId))
    // Chats from the inbox are already on the board as chats.
    .where(and(leadScope(session), or(isNull(L.externalRef), notLike(L.externalRef, "engage:%"))))
    .orderBy(desc(L.lastActivityAt))
    .limit(400);
  const crm = rows.map(({ lead: l, agent }) => {
    const base = TO_ENGAGE[l.status];
    const own = l.stage?.startsWith("e:") ? l.stage.slice(2) : null;
    const col = own ? stages.find((s) => s.key === own && s.base === base) : null;
    return {
      id: l.id, name: l.name, phone: l.phone ?? "", source: l.source, sourceLabel: SOURCE_LABELS[l.source],
      base, column: col ? col.key : null, score: l.score,
      wants: [l.bedrooms != null ? `${l.bedrooms}BR` : null, l.propertyType, l.area].filter(Boolean).join(" · "),
      budget: l.budgetMin || l.budgetMax ? formatBudget(l.budgetMin, l.budgetMax, session.org.currency) : "",
      agent, at: l.lastActivityAt.toISOString(),
    };
  });
  return { stages, canEdit, crm };
}

/** Move a CRM lead between pipeline columns: its CRM stage follows. */
export async function moveCrmLeadAction(id: string, column: string): Promise<{ error?: string }> {
  const session = await requireUser();
  const col = boardStages(session.org.boards, "engage").find((s) => s.key === column);
  const status = col && TO_CRM[col.base];
  if (!col || !status) return { error: "That column no longer exists." };
  const [lead] = await db.select({ id: schema.leads.id, status: schema.leads.status }).from(schema.leads).where(and(leadScope(session), eq(schema.leads.id, id))).limit(1);
  if (!lead) return { error: "That lead isn't yours to move." };
  // Only change the CRM stage when the column really means a different one (Contacted stays Contacted in "New").
  if (TO_ENGAGE[lead.status] !== col.base) await changeStatus(session, [id], status, status === "lost" ? "other" : null);
  await db.update(schema.leads).set({ stage: col.key === col.base ? null : `e:${col.key}` }).where(inArray(schema.leads.id, [id]));
  revalidatePath("/leads");
  return {};
}
