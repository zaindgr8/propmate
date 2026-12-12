import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "../db";
import { canManage } from "../auth";
import { canSee, type Session } from "../team";
import { leadScope } from "./access";
import { boardStages } from "@/lib/boards";

const L = schema.leads;

/** Of these leads, the ones this person may change. */
const mine = (session: Session, ids: string[]) => (ids.length ? db.select().from(L).where(and(leadScope(session), inArray(L.id, ids))) : Promise.resolve([]));

/** Moves leads to a stage and writes it on each one's timeline. Returns how many changed. */
export async function changeStatus(session: Session, ids: string[], status: schema.LeadStatus, reason: schema.LostReason | null): Promise<number> {
  const lostReason = status === "lost" ? (reason ?? "other") : null;
  const changed = (await mine(session, ids)).filter((l) => l.status !== status || l.lostReason !== lostReason);
  if (!changed.length) return 0;
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(L)
      .set({
        status,
        lostReason,
        // A new status leaves the company's own column (moveToColumn puts it back where asked).
        stage: null,
        updatedAt: now,
        lastActivityAt: now,
        ...(status !== "new" ? { firstResponseAt: sql`coalesce(${L.firstResponseAt}, ${now.toISOString()}::timestamptz)` } : {}),
      })
      .where(inArray(L.id, changed.map((l) => l.id)));
    await tx.insert(schema.activities).values(
      changed.map((l) => ({
        orgId: session.org.id,
        leadId: l.id,
        userId: session.user.id,
        type: "status_change" as const,
        meta: { from: l.status, to: status, ...(lostReason ? { lostReason } : {}) },
      })),
    );
  });
  return changed.length;
}

/** Gives leads to an agent (managers only). One alert, however many leads. */
export async function assignLeads(session: Session, ids: string[], toUserId: string): Promise<number> {
  if (!canManage(session.user.role) || !canSee(session, toUserId)) return 0;
  const [agent] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(and(eq(schema.users.id, toUserId), eq(schema.users.orgId, session.org.id), eq(schema.users.isActive, true)))
    .limit(1);
  if (!agent) return 0;
  const moved = (await mine(session, ids)).filter((l) => l.assignedToId !== agent.id);
  if (!moved.length) return 0;
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.update(L).set({ assignedToId: agent.id, assignedAt: now, pooledAt: null, updatedAt: now }).where(inArray(L.id, moved.map((l) => l.id)));
    await tx.insert(schema.activities).values(
      moved.map((l) => ({
        orgId: session.org.id,
        leadId: l.id,
        userId: session.user.id,
        type: "assignment" as const,
        meta: { fromUserId: l.assignedToId, toUserId: agent.id, auto: false },
      })),
    );
    if (agent.id !== session.user.id) {
      const one = moved.length === 1 ? moved[0] : null;
      await tx.insert(schema.notifications).values({
        orgId: session.org.id,
        userId: agent.id,
        type: "assigned",
        leadId: one?.id ?? null,
        title: `${session.user.name} assigned you ${one ? one.name : `${moved.length} leads`}`,
        body: one?.area ? `Looking in ${one.area}` : null,
      });
    }
  });
  return moved.length;
}

/** The same follow-up on every lead, for each lead's own agent, tomorrow at 10:00 Dubai time. */
export async function addTasks(session: Session, ids: string[], title: string): Promise<number> {
  const found = await mine(session, ids);
  if (!found.length) return 0;
  const tomorrow = new Date(Date.now() + 4 * 3_600_000 + 86_400_000).toISOString().slice(0, 10);
  await db.insert(schema.tasks).values(
    found.map((l) => ({
      orgId: session.org.id,
      leadId: l.id,
      assignedToId: l.assignedToId ?? session.user.id,
      title,
      type: "follow_up" as const,
      dueAt: new Date(`${tomorrow}T10:00:00+04:00`),
      priority: "medium" as const,
    })),
  );
  return found.length;
}

/** Deletes leads for good, with their timeline, tasks and notes (owners and managers only). Returns how many went. */
export async function deleteLeads(session: Session, ids: string[]): Promise<number> {
  if (!canManage(session.user.role)) return 0;
  const gone = await mine(session, ids);
  if (!gone.length) return 0;
  await db.delete(L).where(and(eq(L.orgId, session.org.id), inArray(L.id, gone.map((l) => l.id))));
  return gone.length;
}

/** Moves leads to a board column: its status, plus the company's own column inside that status. */
export async function moveToColumn(session: Session, ids: string[], column: string, reason: schema.LostReason | null): Promise<number> {
  const stages = boardStages(session.org.boards, "crm");
  const col = stages.find((s) => s.key === column);
  if (!col) return 0;
  const stage = col.key === col.base ? null : col.key;
  const leads = await mine(session, ids);
  const n = await changeStatus(session, ids, col.base as schema.LeadStatus, reason);
  const restage = leads.filter((l) => (l.stage ?? null) !== stage || l.status !== col.base).map((l) => l.id);
  if (restage.length) await db.update(L).set({ stage, updatedAt: new Date() }).where(inArray(L.id, restage));
  return Math.max(n, restage.length);
}
