/**
 * AI first: the AI agent (Freya) talks to new WhatsApp and Instagram chats before any agent.
 *
 *   1. A new chat becomes a CRM lead with no agent yet, held for Freya (aiHoldUntil).
 *   2. Freya replies, finds out what they want, budget, area and timing.
 *   3. As soon as the chat is qualified (or the customer asks for a person, or Freya hands off),
 *      the lead goes to the next agent in turn, with Freya's notes on its timeline.
 *   4. From there lead rotation takes over: if that agent doesn't make contact in time, the
 *      lead moves to the next agent.
 *   If Freya hasn't handed over by the time limit, the lead goes to an agent anyway.
 *
 * Free of Next.js imports so the cron route and the Engage bridge can both run it.
 */
import { and, eq, isNotNull, isNull, like, lt, sql } from "drizzle-orm";
import * as schema from "../db/schema.ts";
import { pickNextAgent, type DB } from "./core.ts";

const L = schema.leads;

/**
 * Hand a held lead to the next agent in turn (or the lead pool if nobody takes leads).
 * `notes` is what Freya found out, written on the lead's timeline. Returns the agent's id,
 * null if it went to the pool, or undefined if the lead wasn't held (already handed over).
 */
export async function handOver(db: DB, orgId: string, leadId: string, why: string, notes?: string): Promise<string | null | undefined> {
  return db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    const [lead] = await tx
      .select({ id: L.id, name: L.name })
      .from(L)
      .where(and(eq(L.id, leadId), eq(L.orgId, orgId), isNotNull(L.aiHoldUntil), isNull(L.assignedToId)))
      .for("update")
      .limit(1);
    if (!lead) return undefined;
    const now = new Date();
    const to = await pickNextAgent(t, orgId);
    await tx
      .update(L)
      .set({ aiHoldUntil: null, assignedToId: to, assignedAt: to ? now : null, pooledAt: to ? null : now, updatedAt: now })
      .where(eq(L.id, lead.id));
    await tx.insert(schema.activities).values({
      orgId,
      leadId: lead.id,
      type: "note",
      body: [`AI agent handed this lead over: ${why}.`, notes?.trim()].filter(Boolean).join("\n\n").slice(0, 4000),
      meta: { ai: "handover", why },
    });
    if (to) {
      await tx.update(schema.users).set({ lastAssignedAt: now }).where(eq(schema.users.id, to));
      await tx.insert(schema.activities).values({ orgId, leadId: lead.id, type: "assignment", meta: { toUserId: to, auto: true, from: "ai" } });
      await tx.insert(schema.notifications).values({
        orgId,
        userId: to,
        type: "assigned",
        leadId: lead.id,
        title: `New lead from the AI agent: ${lead.name}`,
        body: notes?.trim() ? notes.trim().slice(0, 240) : "The AI agent has the first details. Call or WhatsApp them now.",
      });
    }
    return to;
  });
}

/** Hand over the held lead that came from this Engage chat (conversation id, e.g. "whatsapp:+9715…"). */
export async function handOverChat(db: DB, orgId: string, conversationId: string, why: string, notes?: string) {
  const [lead] = await db
    .select({ id: L.id })
    .from(L)
    .where(and(eq(L.orgId, orgId), isNotNull(L.aiHoldUntil), isNull(L.assignedToId), like(L.externalRef, `engage:%:${conversationId.replace(/[%_\\]/g, "\\$&")}`)))
    .limit(1);
  return lead ? handOver(db, orgId, lead.id, why, notes) : undefined;
}

/** Leads Freya has held past the time limit go to an agent anyway. Run from the rotation cron. */
export async function releaseExpiredHolds(db: DB, now = new Date()) {
  const due = await db
    .select({ id: L.id, orgId: L.orgId })
    .from(L)
    .where(and(isNotNull(L.aiHoldUntil), isNull(L.assignedToId), lt(L.aiHoldUntil, now)))
    .orderBy(sql`${L.aiHoldUntil} asc`)
    .limit(200);
  let n = 0;
  for (const l of due) if ((await handOver(db, l.orgId, l.id, "time limit reached")) !== undefined) n++;
  return n;
}
