/**
 * Lead rotation: no new lead is left waiting.
 *
 * If the agent who got a new lead hasn't contacted it (first call, WhatsApp, email,
 * site visit or status change) within the company's time limit, the lead moves on:
 *   - circulate: to the next agent in turn, up to `maxHops` agents, then the fallback
 *   - escalate:  to a manager (or the chosen person)
 *   - pool:      into the shared lead pool, where any agent can take it
 * Old leads with no activity for `staleDays` get a re-engage task, or go to the pool.
 *
 * Free of Next.js imports so the cron route, page loads and scripts can all run it.
 */
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, notInArray, sql } from "drizzle-orm";
import * as schema from "../db/schema.ts";
import type { DB } from "./core.ts";
import { releaseExpiredHolds } from "./freya.ts";

const DUBAI_MS = 4 * 3_600_000; // UTC+4, no daylight saving
const MIN = 60_000;
const DAY = 86_400_000;
const BATCH = 100;

export type RotationSummary = { moved: number; escalated: number; pooled: number; reminded: number; stalePooled: number; skipped?: string };

/** Milliseconds between two moments that fall inside the daily working window (Dubai time). */
export function workingMs(from: Date, to: Date, startHour: number, endHour: number): number {
  if (to <= from) return 0;
  if (endHour <= startHour) return to.getTime() - from.getTime();
  let total = 0;
  const a = from.getTime(), b = to.getTime();
  // Walk Dubai calendar days from the day `from` falls on.
  let day = Math.floor((a + DUBAI_MS) / DAY) * DAY - DUBAI_MS;
  for (let i = 0; i < 400 && day < b; i++, day += DAY) {
    const ws = day + startHour * 3_600_000, we = day + endHour * 3_600_000;
    const s = Math.max(a, ws), e = Math.min(b, we);
    if (e > s) total += e - s;
  }
  return total;
}

type Settings = schema.LeadRotation;
type Agent = { id: string; name: string; role: schema.User["role"]; receivesLeads: boolean };

async function loadAgents(db: DB, orgId: string): Promise<Agent[]> {
  return db
    .select({ id: schema.users.id, name: schema.users.name, role: schema.users.role, receivesLeads: schema.users.receivesLeads })
    .from(schema.users)
    .where(and(eq(schema.users.orgId, orgId), eq(schema.users.isActive, true)))
    .orderBy(sql`${schema.users.lastAssignedAt} asc nulls first`, asc(schema.users.createdAt));
}

function escalationTarget(s: Settings, agents: Agent[]): Agent | null {
  return (
    (s.escalateToId ? agents.find((a) => a.id === s.escalateToId) : undefined) ??
    agents.find((a) => a.role === "manager") ??
    agents.find((a) => a.role === "owner") ??
    null
  );
}

/** Run rotation for one company. Safe to call often: it runs at most once every 50 seconds per company. */
export async function runRotation(db: DB, orgId: string, opts: { force?: boolean; now?: Date } = {}): Promise<RotationSummary> {
  const now = opts.now ?? new Date();
  const out: RotationSummary = { moved: 0, escalated: 0, pooled: 0, reminded: 0, stalePooled: 0 };
  const R = schema.leadRotation;

  // Claim this run atomically, so two servers never rotate the same company at once.
  const [s] = await db
    .update(R)
    .set({ lastRunAt: now })
    .where(
      and(
        eq(R.orgId, orgId),
        eq(R.enabled, true),
        opts.force ? undefined : sql`(${R.lastRunAt} is null or ${R.lastRunAt} < ${new Date(now.getTime() - 50_000).toISOString()}::timestamptz)`,
      ),
    )
    .returning();
  if (!s) return { ...out, skipped: "off or ran recently" };

  const agents = await loadAgents(db, orgId);
  const inRotation = agents.filter((a) => a.receivesLeads);
  const nameOf = (id: string | null) => agents.find((a) => a.id === id)?.name ?? "the agent";
  const limitMs = s.minutes * MIN;
  const L = schema.leads;

  // ---- 1. New leads nobody has contacted in time ----
  const due = await db
    .select({ id: L.id, name: L.name, area: L.area, assignedToId: L.assignedToId, assignedAt: L.assignedAt, createdAt: L.createdAt, rotationCount: L.rotationCount })
    .from(L)
    .where(
      and(
        eq(L.orgId, orgId),
        eq(L.status, "new"),
        isNull(L.firstResponseAt),
        isNotNull(L.assignedToId),
        eq(L.rotationDone, false),
        sql`coalesce(${L.assignedAt}, ${L.createdAt}) < ${new Date(now.getTime() - limitMs).toISOString()}::timestamptz`,
      ),
    )
    .orderBy(asc(sql`coalesce(${L.assignedAt}, ${L.createdAt})`))
    .limit(BATCH);

  for (const lead of due) {
    const since = lead.assignedAt ?? lead.createdAt;
    const waited = s.workHoursOnly ? workingMs(since, now, s.workStart, s.workEnd) : now.getTime() - since.getTime();
    if (waited < limitMs) continue;

    let action: "circulate" | "escalate" | "pool" | "stay" = s.mode;
    let to: Agent | null = null;
    if (action === "circulate") {
      if (lead.rotationCount < s.maxHops) {
        const history = await db
          .select({ meta: schema.activities.meta })
          .from(schema.activities)
          .where(and(eq(schema.activities.leadId, lead.id), eq(schema.activities.type, "assignment")));
        const had = new Set<string>([lead.assignedToId!, ...history.flatMap((h) => [h.meta?.toUserId, h.meta?.fromUserId] as string[]).filter(Boolean)]);
        to = inRotation.find((a) => !had.has(a.id)) ?? null;
      }
      if (!to) action = s.fallback;
    }
    if (action === "escalate") {
      to = escalationTarget(s, agents);
      if (!to || to.id === lead.assignedToId) action = "stay";
    }

    const reason = `not contacted within ${s.minutes} minutes`;
    const moved = await db.transaction(async (tx) => {
      const guard = and(
        eq(L.id, lead.id),
        eq(L.assignedToId, lead.assignedToId!),
        eq(L.status, "new"),
        isNull(L.firstResponseAt),
        eq(L.rotationDone, false),
      );
      if (action === "stay") {
        await tx.update(L).set({ rotationDone: true }).where(guard);
        return false;
      }
      const toId = action === "pool" ? null : to!.id;
      const done = await tx
        .update(L)
        .set({
          assignedToId: toId,
          assignedAt: toId ? now : null,
          pooledAt: action === "pool" ? now : null,
          rotationCount: sql`${L.rotationCount} + 1`,
          rotationDone: action !== "circulate",
          updatedAt: now,
        })
        .where(guard)
        .returning({ id: L.id });
      if (!done.length) return false; // contacted or moved meanwhile

      if (toId) await tx.update(schema.users).set({ lastAssignedAt: now }).where(eq(schema.users.id, toId));
      // The open call task follows the lead, with a fresh deadline.
      await tx
        .update(schema.tasks)
        .set({ assignedToId: toId, ...(toId ? { dueAt: new Date(now.getTime() + limitMs) } : {}) })
        .where(and(eq(schema.tasks.leadId, lead.id), eq(schema.tasks.done, false), eq(schema.tasks.assignedToId, lead.assignedToId!)));
      await tx.insert(schema.activities).values({
        orgId,
        leadId: lead.id,
        userId: null,
        type: "assignment",
        meta: { fromUserId: lead.assignedToId, toUserId: toId, auto: true, rotation: action, reason, minutes: s.minutes },
      });

      const notes: (typeof schema.notifications.$inferInsert)[] = [
        {
          orgId,
          userId: lead.assignedToId!,
          type: "system",
          leadId: lead.id,
          title: action === "pool" ? `${lead.name} moved to the lead pool` : `${lead.name} was passed to ${to!.name}`,
          body: `It was ${reason}.`,
        },
      ];
      if (toId) {
        notes.push({
          orgId,
          userId: toId,
          type: "assigned",
          leadId: lead.id,
          title: action === "escalate" ? `Escalated to you: ${lead.name}` : `Lead passed to you: ${lead.name}`,
          body: `${nameOf(lead.assignedToId)} didn't make contact within ${s.minutes} minutes. Call within ${s.minutes} minutes.`,
        });
      } else {
        for (const a of inRotation.filter((a) => a.id !== lead.assignedToId))
          notes.push({ orgId, userId: a.id, type: "new_lead", leadId: lead.id, title: `New lead in the pool: ${lead.name}`, body: lead.area ? `Looking in ${lead.area}. First to take it gets it.` : "First to take it gets it." });
      }
      await tx.insert(schema.notifications).values(notes);
      return true;
    });
    if (moved) {
      if (action === "circulate") out.moved++;
      else if (action === "escalate") out.escalated++;
      else out.pooled++;
    }
  }

  // ---- 2. Old leads with no activity ----
  if (s.staleDays) {
    const cutoff = new Date(now.getTime() - s.staleDays * DAY);
    const stale = await db
      .select({ id: L.id, name: L.name, assignedToId: L.assignedToId })
      .from(L)
      .where(and(eq(L.orgId, orgId), notInArray(L.status, ["new", "won", "lost"]), isNotNull(L.assignedToId), lt(L.lastActivityAt, cutoff)))
      .orderBy(asc(L.lastActivityAt))
      .limit(BATCH);
    if (stale.length) {
      const ids = stale.map((l) => l.id);
      if (s.staleAction === "remind") {
        // Skip leads that already have an open task, or got a re-engage task in this window.
        const busy = await db
          .selectDistinct({ leadId: schema.tasks.leadId })
          .from(schema.tasks)
          .where(
            and(
              inArray(schema.tasks.leadId, ids),
              sql`(${schema.tasks.done} = false or (${schema.tasks.title} like 'Re-engage %' and ${schema.tasks.createdAt} > ${cutoff.toISOString()}::timestamptz))`,
            ),
          );
        const skip = new Set(busy.map((b) => b.leadId));
        const todo = stale.filter((l) => !skip.has(l.id));
        if (todo.length) {
          await db.insert(schema.tasks).values(
            todo.map((l) => ({
              orgId,
              leadId: l.id,
              assignedToId: l.assignedToId,
              title: `Re-engage ${l.name} · no activity for ${s.staleDays} days`,
              type: "follow_up" as const,
              dueAt: now,
              priority: "medium" as const,
            })),
          );
          out.reminded += todo.length;
        }
      } else {
        for (const l of stale) {
          const ok = await db.transaction(async (tx) => {
            const done = await tx
              .update(L)
              .set({ assignedToId: null, assignedAt: null, pooledAt: now, rotationDone: true, updatedAt: now })
              .where(and(eq(L.id, l.id), eq(L.assignedToId, l.assignedToId!), lt(L.lastActivityAt, cutoff)))
              .returning({ id: L.id });
            if (!done.length) return false;
            await tx.update(schema.tasks).set({ assignedToId: null }).where(and(eq(schema.tasks.leadId, l.id), eq(schema.tasks.done, false)));
            await tx.insert(schema.activities).values({
              orgId,
              leadId: l.id,
              type: "assignment",
              meta: { fromUserId: l.assignedToId, toUserId: null, auto: true, rotation: "stale", reason: `no activity for ${s.staleDays} days`, days: s.staleDays },
            });
            await tx.insert(schema.notifications).values({
              orgId,
              userId: l.assignedToId!,
              type: "system",
              leadId: l.id,
              title: `${l.name} moved to the lead pool`,
              body: `No activity for ${s.staleDays} days.`,
            });
            return true;
          });
          if (ok) out.stalePooled++;
        }
      }
    }
  }
  return out;
}

/** Run rotation for every company that has it switched on (for the cron route). */
export async function runRotationForAll(db: DB, now = new Date()) {
  // Leads the AI agent held past her time limit go to an agent first, so rotation can time them.
  await releaseExpiredHolds(db, now).catch((e) => console.error("[ai-first]", e instanceof Error ? e.message : e));
  const orgs = await db.select({ orgId: schema.leadRotation.orgId }).from(schema.leadRotation).where(eq(schema.leadRotation.enabled, true));
  const results: Record<string, RotationSummary> = {};
  for (const o of orgs) results[o.orgId] = await runRotation(db, o.orgId, { now });
  return results;
}

/** Take a lead from the pool. Returns false if someone else got it first. */
export async function claimPoolLead(db: DB, orgId: string, leadId: string, user: { id: string; name: string }) {
  const L = schema.leads;
  const now = new Date();
  return db.transaction(async (tx) => {
    const [lead] = await tx
      .update(L)
      .set({ assignedToId: user.id, assignedAt: now, pooledAt: null, updatedAt: now })
      .where(and(eq(L.id, leadId), eq(L.orgId, orgId), isNull(L.assignedToId), isNotNull(L.pooledAt)))
      .returning({ id: L.id, name: L.name, status: L.status });
    if (!lead) return false;
    await tx.update(schema.users).set({ lastAssignedAt: now }).where(eq(schema.users.id, user.id));
    const moved = await tx
      .update(schema.tasks)
      .set({ assignedToId: user.id })
      .where(and(eq(schema.tasks.leadId, leadId), eq(schema.tasks.done, false), isNull(schema.tasks.assignedToId)))
      .returning({ id: schema.tasks.id });
    if (!moved.length) {
      await tx.insert(schema.tasks).values({
        orgId,
        leadId,
        assignedToId: user.id,
        title: `Call ${lead.name} · taken from the lead pool`,
        type: "call",
        dueAt: new Date(now.getTime() + 15 * MIN),
        priority: "high",
      });
    }
    await tx.insert(schema.activities).values({
      orgId,
      leadId,
      userId: user.id,
      type: "assignment",
      meta: { toUserId: user.id, auto: false, claimed: true },
    });
    return true;
  });
}

/** Leads waiting in the pool, newest first (no contact details: those come with taking the lead). */
export async function poolLeads(db: DB, orgId: string, limit = 200) {
  const L = schema.leads;
  return db
    .select({
      id: L.id,
      name: L.name,
      source: L.source,
      status: L.status,
      purpose: L.purpose,
      propertyType: L.propertyType,
      area: L.area,
      bedrooms: L.bedrooms,
      budgetMin: L.budgetMin,
      budgetMax: L.budgetMax,
      score: L.score,
      pooledAt: L.pooledAt,
      createdAt: L.createdAt,
    })
    .from(L)
    .where(and(eq(L.orgId, orgId), isNull(L.assignedToId), isNotNull(L.pooledAt)))
    .orderBy(desc(L.pooledAt))
    .limit(limit);
}

export async function poolCount(db: DB, orgId: string) {
  const [r] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(schema.leads)
    .where(and(eq(schema.leads.orgId, orgId), isNull(schema.leads.assignedToId), isNotNull(schema.leads.pooledAt)));
  return r?.n ?? 0;
}
