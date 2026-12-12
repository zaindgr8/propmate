import "server-only";
import { after } from "next/server";
import { db } from "@/server/db";
import { ingestLead } from "@/server/leads/core";
import { handOverChat } from "@/server/leads/freya";
import type { Lead } from "../whatsapp/types";

// Engage runs inside Orqad AI CRM: new WhatsApp chats, Instagram DMs and voice-call contacts
// go straight into the company's CRM Leads (de-duplicated, scored and assigned like any lead).

export interface CrmLink { orgId: string; url?: string }
export interface CrmLead { name: string; phone?: string; email?: string; source: "whatsapp" | "instagram" | "other"; message?: string; externalRef: string }

/** Add new leads to the linked CRM company. Never throws: the inbox and calls must keep working. */
export async function pushLeadsToCrm(link: CrmLink | undefined, leads: CrmLead[]) {
  if (!link?.orgId || !leads.length) return;
  for (const l of leads) {
    if (!l.name?.trim() || (!l.phone && !l.email)) continue;
    try {
      await ingestLead(db, link.orgId, {
        name: l.name.trim().slice(0, 120), phone: l.phone ?? null, email: l.email ?? null,
        source: l.source, message: l.message?.slice(0, 2000) ?? null, externalRef: l.externalRef.slice(0, 200),
      });
    } catch (e) {
      console.error("[crm] lead failed", e instanceof Error ? e.message : e);
    }
  }
}

export const pushLeadToCrm = (link: CrmLink | undefined, lead: CrmLead) => pushLeadsToCrm(link, [lead]);

/** Run a push after the response when there is a request, or straight away when there isn't. */
export function later(fn: () => Promise<unknown>) {
  try { after(fn); } catch { void fn(); }
}

/**
 * AI first: the AI agent has what the team needs (or handed the chat to a person), so the CRM lead
 * she was holding goes to the next agent in turn, with her notes. Does nothing if it wasn't held.
 */
export async function handOverToTeam(link: CrmLink | undefined, conversationId: string, why: string, notes?: string) {
  if (!link?.orgId) return;
  try {
    await handOverChat(db, link.orgId, conversationId, why, notes);
  } catch (e) {
    console.error("[crm] hand-over failed", e instanceof Error ? e.message : e);
  }
}

/** What the AI agent found out, as a short note for the agent who takes over. */
export function leadNotes(lead: Lead | undefined): string {
  if (!lead) return "";
  const rows: [string, string | undefined][] = [
    ["Wants", lead.intent], ["Interested in", lead.interest], ["Budget", lead.budget], ["Email", lead.email],
    ["Summary", lead.summary], ["Next step", lead.nextStep],
  ];
  return rows.filter(([, v]) => v?.trim()).map(([k, v]) => `${k}: ${v!.trim()}`).join("\n");
}
