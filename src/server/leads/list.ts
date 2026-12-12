import "server-only";
import { and, asc, desc, eq, ilike, isNull, lt, notInArray, inArray, gte, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "../db";
import { canManage } from "../auth";
import type { Session } from "../team";
import { leadScope } from "./access";
import { CHANNELS, type LeadQuery } from "@/lib/lead-view";

const L = schema.leads;

/** Text someone typed, for ILIKE: % and _ mean themselves. */
export const like = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

/** Name, phone, email or area contains this. */
export function leadMatches(q: string): SQL {
  const digits = q.replace(/\D/g, "");
  // People type 050…; numbers are stored as 97150….
  const phone = digits.replace(/^0+/, "");
  return or(ilike(L.name, like(q)), ilike(L.email, like(q)), ilike(L.area, like(q)), ilike(L.propertyType, like(q)), ...(phone.length >= 3 ? [ilike(L.phone, `%${phone}%`)] : []))!;
}

/** The leads this person may see that match the page's filters. */
export function leadWhere(session: Session, query: LeadQuery): SQL {
  const open = notInArray(L.status, ["won", "lost"]);
  const view: Record<LeadQuery["view"], SQL | undefined> = {
    all: undefined,
    uncalled: and(open, isNull(L.firstResponseAt)),
    hot: and(open, gte(L.score, 80)),
    quiet: and(open, lt(L.lastActivityAt, new Date(Date.now() - 3 * 86_400_000))),
    closing: inArray(L.status, ["viewing", "negotiation"]),
    unassigned: isNull(L.assignedToId),
  };
  return and(
    leadScope(session),
    view[query.view],
    query.status ? eq(L.status, query.status) : undefined,
    query.source ? eq(L.source, query.source) : undefined,
    query.from.length ? inArray(L.source, CHANNELS.filter((c) => query.from.includes(c.key)).flatMap((c) => c.sources)) : undefined,
    query.temp === "hot" ? gte(L.score, 80) : query.temp === "warm" ? and(gte(L.score, 60), lt(L.score, 80)) : query.temp === "cool" ? lt(L.score, 60) : undefined,
    query.agent && canManage(session.user.role) ? eq(L.assignedToId, query.agent) : undefined,
    query.q ? leadMatches(query.q) : undefined,
  )!;
}

export function leadOrder(query: LeadQuery): SQL[] {
  const column = {
    activity: L.lastActivityAt,
    created: L.createdAt,
    score: L.score,
    budget: sql`coalesce(${L.budgetMax}, ${L.budgetMin})`,
    name: sql`lower(${L.name})`,
  }[query.sort];
  const by = query.dir === "asc" ? asc(column) : desc(column);
  // Leads with no budget go last whichever way it's sorted. The id keeps pages steady when values tie.
  return [query.sort === "budget" ? sql`${by} nulls last` : by, asc(L.id)];
}

/** Saved views: mine and the ones shared with the company. Null until migration 0019 has run. */
export async function savedViews(session: Session) {
  const V = schema.savedViews;
  try {
    return await db
      .select({ id: V.id, name: V.name, query: V.query, shared: V.shared, userId: V.userId })
      .from(V)
      .where(and(eq(V.orgId, session.org.id), or(eq(V.userId, session.user.id), eq(V.shared, true))))
      .orderBy(asc(V.createdAt))
      .limit(50);
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "42P01") return null;
    throw e;
  }
}
