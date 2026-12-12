/**
 * Lead engine: normalisation, de-duplication, scoring and auto-assignment.
 *
 * Kept free of Next.js imports so it can run from the API, server actions,
 * background workers and the seed script alike.
 */
import { and, asc, eq, notInArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../db/schema.ts";
import { SOURCE_LABELS } from "../../lib/labels.ts";
import { normalizePhone } from "../../lib/phone.ts";
import type { LeadSource, LeadStatus, Purpose } from "../db/schema.ts";

export type DB = PostgresJsDatabase<typeof schema>;

export interface LeadInput {
  name: string;
  phone?: string | null;
  email?: string | null;
  source?: LeadSource;
  purpose?: Purpose;
  propertyType?: string | null;
  area?: string | null;
  bedrooms?: number | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
  message?: string | null;
  externalRef?: string | null;
  assignedToId?: string | null;
  /** Imports only: the stage the lead had in the old system, and when it came in. */
  status?: LeadStatus;
  createdAt?: Date | null;
}

export interface IngestResult {
  leadId: string;
  duplicate: boolean;
  assignedToId: string | null;
}

/** Bulk import: no per-lead alerts, an optional follow-up task, and a tag tying rows to the import. */
export interface BulkOptions {
  importId: string;
  fileName: string;
  /** Leave leads without an assignee instead of round-robin. */
  unassigned: boolean;
  /** Add a "call" task, due tomorrow, to each new open lead. */
  createTask: boolean;
  /** Existing open lead with the same phone/email: leave it alone instead of logging a repeat enquiry. */
  skipExisting: boolean;
}

export { normalizePhone };

const SOURCE_WEIGHT: Record<LeadSource, number> = {
  referral: 30,
  walk_in: 28,
  property_finder: 22,
  bayut: 22,
  website: 20,
  whatsapp: 18,
  dubizzle: 15,
  google: 14,
  meta: 10,
  other: 8,
  google_form: 16,
  email: 16,
  qr_code: 14,
  linkedin: 12,
  facebook: 10,
  instagram: 10,
  tiktok: 8,
};

/**
 * Rule-based score v0 (0–100). Will be replaced by the AI scoring model in
 * Phase 3; kept deterministic so agents can understand why a lead is hot.
 */
export function scoreLead(input: LeadInput): number {
  let score = SOURCE_WEIGHT[input.source ?? "other"];
  if (input.phone) score += 15;
  if (input.email) score += 5;
  if (input.budgetMax || input.budgetMin) score += 15;
  if ((input.budgetMax ?? input.budgetMin ?? 0) >= 3_000_000) score += 10;
  if (input.area) score += 8;
  if (input.propertyType) score += 4;
  if (input.bedrooms != null) score += 3;
  if (input.message && input.message.trim().length > 20) score += 5;
  if (input.purpose === "buy" || input.purpose === "sell") score += 5;
  return Math.min(100, score);
}

/** Sources the AI agent talks to herself: the chat is in the Engage inbox. */
export const AI_FIRST_SOURCES: LeadSource[] = ["whatsapp", "instagram"];

/** With "AI first" on, how long a new chat stays with the AI agent before an agent gets it anyway. Null = assign now. */
export async function aiHoldFor(db: DB, orgId: string, source: LeadSource | undefined, now = new Date()): Promise<Date | null> {
  if (!source || !AI_FIRST_SOURCES.includes(source)) return null;
  const [r] = await db
    .select({ on: schema.leadRotation.aiFirst, minutes: schema.leadRotation.aiMinutes })
    .from(schema.leadRotation)
    .where(eq(schema.leadRotation.orgId, orgId))
    .limit(1);
  return r?.on ? new Date(now.getTime() + Math.max(5, r.minutes) * 60_000) : null;
}

/** Pick the next agent by round-robin: the active agent assigned longest ago. */
export async function pickNextAgent(db: DB, orgId: string): Promise<string | null> {
  const [next] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(
      and(
        eq(schema.users.orgId, orgId),
        eq(schema.users.isActive, true),
        eq(schema.users.receivesLeads, true),
      ),
    )
    .orderBy(sql`${schema.users.lastAssignedAt} asc nulls first`, asc(schema.users.createdAt))
    .limit(1);
  return next?.id ?? null;
}

/**
 * Create a lead, or attach the enquiry to an existing open lead with the same
 * phone/email. New leads are scored and auto-assigned.
 */
export async function ingestLead(
  db: DB,
  orgId: string,
  input: LeadInput,
  actorUserId: string | null = null,
  bulk: BulkOptions | null = null,
): Promise<IngestResult> {
  const phone = normalizePhone(input.phone);
  const email = input.email?.trim().toLowerCase() || null;
  const normalized: LeadInput = { ...input, phone, email };

  return db.transaction(async (tx) => {
    // 1. De-duplicate against open leads (same person enquiring from several portals).
    const match = phone ?? email;
    if (match) {
      const [existing] = await tx
        .select({ id: schema.leads.id, assignedToId: schema.leads.assignedToId })
        .from(schema.leads)
        .where(
          and(
            eq(schema.leads.orgId, orgId),
            phone ? eq(schema.leads.phone, phone) : eq(schema.leads.email, email!),
            notInArray(schema.leads.status, ["won", "lost"]),
          ),
        )
        .limit(1);

      if (existing) {
        if (bulk?.skipExisting) return { leadId: existing.id, duplicate: true, assignedToId: existing.assignedToId };
        await tx.insert(schema.activities).values({
          orgId,
          leadId: existing.id,
          userId: actorUserId,
          type: "duplicate",
          body: input.message ?? null,
          meta: { source: input.source ?? "other", externalRef: input.externalRef ?? null, ...(bulk ? { import: bulk.importId, file: bulk.fileName } : {}) },
        });
        await tx
          .update(schema.leads)
          .set({ lastActivityAt: new Date(), updatedAt: new Date() })
          .where(eq(schema.leads.id, existing.id));
        if (existing.assignedToId && !bulk) {
          await tx.insert(schema.notifications).values({
            orgId,
            userId: existing.assignedToId,
            type: "new_lead",
            leadId: existing.id,
            title: `Repeat enquiry from ${SOURCE_LABELS[input.source ?? "other"]}: ${input.name.trim()}`,
            body: "Your lead is asking again. A good moment to call.",
          });
        }
        return { leadId: existing.id, duplicate: true, assignedToId: existing.assignedToId };
      }
    }

    // 2. Assign (explicit assignee wins, otherwise round-robin). With "AI first" on, a new chat
    //    waits for the AI agent instead, who hands it over once she has the details (leads/freya.ts).
    const aiHoldUntil = input.assignedToId || bulk ? null : await aiHoldFor(tx as unknown as DB, orgId, input.source);
    const assignedToId = input.assignedToId ?? (bulk?.unassigned || aiHoldUntil ? null : await pickNextAgent(tx as unknown as DB, orgId));
    const status = input.status ?? "new";
    const open = status !== "won" && status !== "lost";
    const at = input.createdAt ?? new Date();

    const [lead] = await tx
      .insert(schema.leads)
      .values({
        orgId,
        name: input.name.trim(),
        phone,
        email,
        source: input.source ?? "other",
        status,
        purpose: input.purpose ?? "buy",
        propertyType: input.propertyType ?? null,
        area: input.area ?? null,
        bedrooms: input.bedrooms ?? null,
        budgetMin: input.budgetMin ?? null,
        budgetMax: input.budgetMax ?? null,
        message: input.message ?? null,
        externalRef: input.externalRef ?? null,
        score: scoreLead(normalized),
        assignedToId,
        assignedAt: assignedToId ? new Date() : null,
        aiHoldUntil,
        // Imported leads are history, not fresh enquiries: rotation leaves them alone.
        rotationDone: !!bulk,
        firstResponseAt: status !== "new" ? at : null,
        ...(input.createdAt ? { createdAt: at, lastActivityAt: at } : {}),
      })
      .returning({ id: schema.leads.id });

    await tx.insert(schema.activities).values({
      orgId,
      leadId: lead.id,
      userId: actorUserId,
      type: "created",
      body: input.message ?? null,
      meta: { source: input.source ?? "other", ...(bulk ? { import: bulk.importId, file: bulk.fileName } : {}) },
      ...(input.createdAt ? { createdAt: at } : {}),
    });

    if (assignedToId) {
      await tx
        .update(schema.users)
        .set({ lastAssignedAt: new Date() })
        .where(eq(schema.users.id, assignedToId));
      await tx.insert(schema.activities).values({
        orgId,
        leadId: lead.id,
        userId: actorUserId,
        type: "assignment",
        meta: { toUserId: assignedToId, auto: !input.assignedToId },
      });
      if (bulk) {
        // One summary notification per agent is sent when the whole import finishes.
        if (bulk.createTask && open) {
          const due = new Date();
          due.setDate(due.getDate() + 1);
          due.setHours(10, 0, 0, 0);
          await tx.insert(schema.tasks).values({
            orgId,
            leadId: lead.id,
            assignedToId,
            title: `Call ${input.name.trim()} · imported lead`,
            type: "call",
            dueAt: due,
            priority: "medium",
          });
        }
        return { leadId: lead.id, duplicate: false, assignedToId };
      }
      // Speed-to-lead: every new lead gets a "call within 15 minutes" task.
      await tx.insert(schema.tasks).values({
        orgId,
        leadId: lead.id,
        assignedToId,
        title: `Call ${input.name.trim()} · new ${SOURCE_LABELS[input.source ?? "other"]} lead`,
        type: "call",
        dueAt: new Date(Date.now() + 15 * 60 * 1000),
        priority: "high",
      });
      // Tell the agent right away (shown in the notifications bell).
      await tx.insert(schema.notifications).values({
        orgId,
        userId: assignedToId,
        type: "new_lead",
        leadId: lead.id,
        title: `New lead from ${SOURCE_LABELS[input.source ?? "other"]}: ${input.name.trim()}`,
        body: [input.bedrooms != null ? `${input.bedrooms}-bed` : null, input.propertyType, input.area].filter(Boolean).join(", ") || "Call within 15 minutes",
      });
    }

    return { leadId: lead.id, duplicate: false, assignedToId };
  });
}
