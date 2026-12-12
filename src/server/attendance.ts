import "server-only";
import { and, desc, eq, gte } from "drizzle-orm";
import { db, schema } from "./db";

const DUBAI = 4 * 3_600_000;
export const dubaiDay = (ms: number) => new Date(ms + DUBAI).toISOString().slice(0, 10);

export type WorkDay = { day: string; checkInAt: string; checkOutAt: string | null };

/** My check-ins from Monday of last week to today (Dubai days), newest first. */
export async function myWorkDays(userId: string, now: number): Promise<WorkDay[]> {
  const d = new Date(now + DUBAI);
  const sinceMonday = (d.getUTCDay() + 6) % 7; // 0 on Monday
  const from = dubaiDay(now - (sinceMonday + 7) * 86_400_000);
  const rows = await db
    .select({ day: schema.attendance.workDate, checkInAt: schema.attendance.checkInAt, checkOutAt: schema.attendance.checkOutAt })
    .from(schema.attendance)
    .where(and(eq(schema.attendance.userId, userId), gte(schema.attendance.workDate, from)))
    .orderBy(desc(schema.attendance.workDate));
  return rows.map((r) => ({ day: String(r.day), checkInAt: r.checkInAt.toISOString(), checkOutAt: r.checkOutAt?.toISOString() ?? null }));
}
