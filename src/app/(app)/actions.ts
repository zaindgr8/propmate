"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, count, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { canSee, inTeam, loadPeople } from "@/server/team";
import { GIVEN_LEVELS, leads } from "@/lib/team";
import { db, schema } from "@/server/db";
import { canManage, destroySession, requireUser } from "@/server/auth";
import { orgHasProduct } from "@/server/products";
import { getAccessibleLead } from "@/server/leads/access";
import { assignLeads, changeStatus } from "@/server/leads/changes";
import { ingestLead } from "@/server/leads/core";

const optionalText = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();
const optionalInt = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : Number(v.replace(/[,\s]/g, ""))))
  .pipe(z.number().int().min(0).nullable())
  .optional();

export type FormState = { error?: string } | undefined;

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

const NewLead = z.object({
  name: z.string().trim().min(1, "Name is required"),
  phone: optionalText,
  email: optionalText,
  source: z.enum(schema.leadSourceEnum.enumValues),
  purpose: z.enum(schema.purposeEnum.enumValues),
  propertyType: optionalText,
  area: optionalText,
  bedrooms: optionalInt,
  budgetMin: optionalInt,
  budgetMax: optionalInt,
  message: optionalText,
  assignedToId: optionalText,
});

export async function createLeadAction(_: FormState, formData: FormData): Promise<FormState> {
  const session = await requireUser();
  const parsed = NewLead.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid lead" };
  if (!parsed.data.phone && !parsed.data.email) return { error: "Add a phone number or email" };

  // Agents create leads for themselves; managers may assign or leave it to round-robin.
  const assignedToId = canManage(session.user.role)
    ? (parsed.data.assignedToId && canSee(session, parsed.data.assignedToId) ? parsed.data.assignedToId : null)
    : session.user.id;

  const result = await ingestLead(db, session.org.id, { ...parsed.data, assignedToId }, session.user.id);
  revalidatePath("/leads");
  revalidatePath("/leads/pipeline");
  redirect(`/leads/${result.leadId}${result.duplicate ? "?duplicate=1" : ""}`);
}

export async function updateLeadStatusAction(leadId: string, formData: FormData) {
  const session = await requireUser();
  const lead = await getAccessibleLead(session, leadId);
  if (!lead) return;
  const status = z.enum(schema.leadStatusEnum.enumValues).parse(formData.get("status"));
  const lostReason =
    status === "lost" ? (z.enum(schema.lostReasonEnum.enumValues).safeParse(formData.get("lostReason")).data ?? "other") : null;
  await changeStatus(session, [lead.id], status, lostReason);
  revalidatePath(`/leads/${leadId}`);
}

const ActivityForm = z.object({
  type: z.enum(["note", "call", "whatsapp", "email", "viewing"]),
  body: z.string().trim().max(5000).optional().default(""),
  outcome: z.enum(["connected", "no_answer", "busy", "wrong_number"]).optional().catch(undefined),
  direction: z.enum(["outgoing", "incoming"]).optional().catch(undefined),
  minutes: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(z.number().min(0).max(600).nullable())
    .optional()
    .catch(null),
});

export async function addActivityAction(leadId: string, formData: FormData) {
  const session = await requireUser();
  const lead = await getAccessibleLead(session, leadId);
  if (!lead) return;
  const parsed = ActivityForm.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;

  const { type, body, outcome, direction, minutes } = parsed.data;
  // Calls carry outcome and talk time so the dashboard can show talk time per agent.
  const meta =
    type === "call"
      ? {
          outcome: outcome ?? "connected",
          direction: direction ?? "outgoing",
          durationSec: (outcome ?? "connected") === "connected" ? Math.round((minutes ?? 0) * 60) : 0,
        }
      : undefined;
  if (!body && type !== "call") return;

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(schema.activities).values({
      orgId: session.org.id,
      leadId: lead.id,
      userId: session.user.id,
      type,
      body: body || null,
      meta,
    });
    const isContact = type !== "note";
    await tx
      .update(schema.leads)
      .set({
        lastActivityAt: now,
        updatedAt: now,
        firstResponseAt: lead.firstResponseAt ?? (isContact ? now : null),
        status: isContact && lead.status === "new" ? "contacted" : lead.status,
      })
      .where(eq(schema.leads.id, lead.id));
  });
  revalidatePath(`/leads/${leadId}`);
}

export async function reassignLeadAction(leadId: string, formData: FormData) {
  const session = await requireUser();
  if (!canManage(session.user.role)) return;
  const lead = await getAccessibleLead(session, leadId);
  if (!lead) return;
  const toUserId = z.uuid().parse(formData.get("assignedToId"));
  await assignLeads(session, [lead.id], toUserId);
  revalidatePath(`/leads/${leadId}`);
}

const TaskForm = z.object({
  title: z.string().trim().min(1).max(300),
  type: z.enum(schema.taskTypeEnum.enumValues).default("follow_up"),
  dueAt: z.string().min(1),
  priority: z.enum(schema.priorityEnum.enumValues),
});

export async function addTaskAction(leadId: string, formData: FormData) {
  const session = await requireUser();
  const lead = await getAccessibleLead(session, leadId);
  if (!lead) return;
  const parsed = TaskForm.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  // The form is in Dubai time, wherever the server is.
  const dueAt = new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(parsed.data.dueAt) ? `${parsed.data.dueAt}:00+04:00` : parsed.data.dueAt);
  if (Number.isNaN(dueAt.getTime())) return;

  await db.insert(schema.tasks).values({
    orgId: session.org.id,
    leadId: lead.id,
    assignedToId: lead.assignedToId ?? session.user.id,
    title: parsed.data.title,
    type: parsed.data.type,
    dueAt,
    priority: parsed.data.priority,
  });
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/tasks");
  revalidatePath("/calendar");
}

export async function toggleTaskAction(taskId: string) {
  const session = await requireUser();
  const scope = canManage(session.user.role)
    ? and(eq(schema.tasks.orgId, session.org.id), inTeam(session, schema.tasks.assignedToId))
    : and(eq(schema.tasks.orgId, session.org.id), eq(schema.tasks.assignedToId, session.user.id));
  const [task] = await db
    .select()
    .from(schema.tasks)
    .where(and(scope, eq(schema.tasks.id, taskId)))
    .limit(1);
  if (!task) return;
  await db
    .update(schema.tasks)
    .set({ done: !task.done, completedAt: task.done ? null : new Date() })
    .where(eq(schema.tasks.id, task.id));
  revalidatePath("/tasks");
  revalidatePath("/dashboard");
  if (task.leadId) revalidatePath(`/leads/${task.leadId}`);
}

const TeamMemberForm = z.object({
  name: z.string().trim().min(2, "Enter a name").max(120),
  email: z.email("Enter a valid email").trim().toLowerCase(),
  role: z.enum(GIVEN_LEVELS).default("agent"),
  department: optionalText,
  managerId: z.preprocess((v) => v || null, z.uuid().nullable()),
  brokerCardNo: optionalText,
  password: z.string().min(8, "Temporary password must be at least 8 characters").max(200),
});

export async function addTeamMemberAction(_: FormState, formData: FormData): Promise<FormState & { ok?: string }> {
  const session = await requireUser();
  if (!canManage(session.user.role)) return { error: "Only owners and managers can add team members." };
  const parsed = TeamMemberForm.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form" };
  if (leads(parsed.data.role) && session.user.role !== "owner") {
    return { error: "Only the owner can add heads and managers." };
  }

  const [taken] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, parsed.data.email))
    .limit(1);
  if (taken) return { error: "Someone with this email already has a Orqad AI CRM account." };

  const [{ n: activeUsers }] = await db
    .select({ n: count() })
    .from(schema.users)
    .where(and(eq(schema.users.orgId, session.org.id), eq(schema.users.isActive, true)));
  if (activeUsers >= session.org.seats) {
    return { error: `Your plan has ${session.org.seats} users and all are in use. Contact the Orqad AI team to add more.` };
  }

  const bcrypt = (await import("bcryptjs")).default;
  const { role: level, department, managerId } = parsed.data;
  const { people, ready } = await loadPeople(session.org.id);
  // Someone a head or manager adds joins their own team; the owner picks.
  const boss = session.user.role === "owner" ? managerId : session.team ? session.user.id : null;
  if (boss && !people.some((p) => p.id === boss && leads(p.level))) return { error: "Pick a head or manager for them to report to." };
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  await db.transaction(async (tx) => {
    const [u] = await tx
      .insert(schema.users)
      .values({
        orgId: session.org.id,
        name: parsed.data.name,
        email: parsed.data.email,
        role: leads(level) ? "manager" : "agent",
        receivesLeads: level !== "support",
        brokerCardNo: parsed.data.brokerCardNo ?? null,
        passwordHash,
      })
      .returning({ id: schema.users.id });
    if (ready) await tx.insert(schema.teamMembers).values({ userId: u.id, orgId: session.org.id, level, department: department ?? null, managerId: boss });
  });
  // One team for every product: if the company has Engage, they join its inbox team now, not on their first visit.
  if (orgHasProduct(session.org, "engage") && process.env.ENGAGE_SUPABASE_URL) {
    try {
      const { linkCrmUser } = await import("@/engage/lib/auth/link");
      await linkCrmUser({ org: { id: session.org.id, name: session.org.name }, user: { email: parsed.data.email, name: parsed.data.name, role: leads(level) ? "manager" : "agent", isPlatformAdmin: false } });
    } catch (e) {
      console.error("[team] Engage account not created yet; it will be on first visit", e);
    }
  }
  revalidatePath("/team");
  revalidatePath("/settings");
  return { ok: `${parsed.data.name} added. Share their email and temporary password with them. The same login works for every product your company has.` };
}

export async function toggleRoutingAction(userId: string) {
  const session = await requireUser();
  if (!canManage(session.user.role) || !canSee(session, userId)) return;
  const [member] = await db
    .select({ id: schema.users.id, receivesLeads: schema.users.receivesLeads })
    .from(schema.users)
    .where(and(eq(schema.users.id, userId), eq(schema.users.orgId, session.org.id)))
    .limit(1);
  if (!member) return;
  await db.update(schema.users).set({ receivesLeads: !member.receivesLeads }).where(eq(schema.users.id, member.id));
  revalidatePath("/settings");
}

/** Mark every notification for me as read. */
export async function markNotificationsReadAction() {
  const session = await requireUser();
  await db
    .update(schema.notifications)
    .set({ readAt: new Date() })
    .where(and(eq(schema.notifications.userId, session.user.id), isNull(schema.notifications.readAt)));
  revalidatePath("/notifications");
}
