"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { addTasks, assignLeads, changeStatus, deleteLeads, moveToColumn } from "@/server/leads/changes";
import { mergeInto } from "@/server/leads/merge";
import { leadParams, parseLeadQuery } from "@/lib/lead-view";

const Change = z.discriminatedUnion("do", [
  z.object({ do: z.literal("status"), status: z.enum(schema.leadStatusEnum.enumValues), lostReason: z.enum(schema.lostReasonEnum.enumValues).nullable().optional() }),
  z.object({ do: z.literal("assign"), to: z.uuid() }),
  z.object({ do: z.literal("task"), title: z.string().trim().min(1).max(300) }),
  z.object({ do: z.literal("delete") }),
  z.object({ do: z.literal("column"), column: z.string().min(1).max(40), lostReason: z.enum(schema.lostReasonEnum.enumValues).nullable().optional() }),
]);
export type LeadChange = z.infer<typeof Change>;

/** One change to one or many leads, from the list or the board. */
export async function changeLeadsAction(ids: string[], change: LeadChange): Promise<{ ok?: string; error?: string }> {
  const session = await requireUser();
  const list = z.array(z.uuid()).min(1).max(200).safeParse(ids);
  const c = Change.safeParse(change);
  if (!list.success || !c.success) return { error: "Pick some leads and try again." };
  const d = c.data;
  const n =
    d.do === "status" ? await changeStatus(session, list.data, d.status, d.lostReason ?? null)
    : d.do === "assign" ? await assignLeads(session, list.data, d.to)
    : d.do === "delete" ? await deleteLeads(session, list.data)
    : d.do === "column" ? await moveToColumn(session, list.data, d.column, d.lostReason ?? null)
    : await addTasks(session, list.data, d.title);
  if (d.do === "delete" && !n) return { error: "Only owners and managers can delete leads." };
  revalidatePath("/leads");
  revalidatePath("/leads/pipeline");
  if (d.do === "task") revalidatePath("/tasks");
  const what = `${n} ${n === 1 ? "lead" : "leads"}`;
  if (d.do === "delete") return { ok: `${what} deleted.` };
  return n ? { ok: d.do === "task" ? `Follow-up added to ${what} for tomorrow at 10:00.` : `${what} updated.` } : { ok: "Nothing needed changing." };
}

export async function mergeLeadsAction(keepId: string, otherIds: string[]): Promise<{ error?: string }> {
  const session = await requireUser();
  const ids = z.object({ keep: z.uuid(), others: z.array(z.uuid()).min(1).max(20) }).safeParse({ keep: keepId, others: otherIds });
  if (!ids.success) return { error: "Pick the leads to merge." };
  let error: string | undefined;
  // One at a time: the kept lead gains details from each, so a match by email can follow a match by phone.
  let left = ids.data.others;
  for (let progress = true; left.length && progress; ) {
    progress = false;
    const again: string[] = [];
    for (const id of left) {
      const r = await mergeInto(session, ids.data.keep, id);
      if (r.error) { error = r.error; again.push(id); } else progress = true;
    }
    left = again;
  }
  revalidatePath("/leads");
  revalidatePath("/leads/pipeline");
  revalidatePath("/leads/duplicates");
  return left.length ? { error } : {};
}

export async function saveViewAction(name: string, query: string, shared: boolean): Promise<{ error?: string }> {
  const session = await requireUser();
  const n = z.string().trim().min(1, "Name the view").max(40, "Use a shorter name").safeParse(name);
  if (!n.success) return { error: n.error.issues[0].message };
  const V = schema.savedViews;
  const [{ n: have }] = await db.select({ n: count() }).from(V).where(and(eq(V.orgId, session.org.id), eq(V.userId, session.user.id)));
  if (have >= 20) return { error: "You have 20 saved views. Delete one first." };
  await db.insert(V).values({
    orgId: session.org.id,
    userId: session.user.id,
    name: n.data,
    query: leadParams(parseLeadQuery(Object.fromEntries(new URLSearchParams(query)))),
    shared: shared && canManage(session.user.role),
  });
  revalidatePath("/leads");
  revalidatePath("/leads/pipeline");
  return {};
}

export async function deleteViewAction(id: string) {
  const session = await requireUser();
  if (!z.uuid().safeParse(id).success) return;
  const V = schema.savedViews;
  await db.delete(V).where(and(eq(V.id, id), eq(V.orgId, session.org.id), eq(V.userId, session.user.id)));
  revalidatePath("/leads");
  revalidatePath("/leads/pipeline");
}
