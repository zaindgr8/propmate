"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, notInArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { inTeam } from "@/server/team";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { loadAiConfig } from "@/server/ai/agent";
import { ProviderError, runReliably } from "@/server/ai/providers";
import { ingestLead } from "@/server/leads/core";
import { FIELD_KEYS, type Field } from "@/lib/lead-import";
import { normalizePhone } from "@/lib/phone";

/* ---------- AI helpers ---------- */

/** Ask the company's AI for structured output by giving it one tool to call. */
async function askAi(orgId: string, userId: string, system: string, prompt: string, tool: { name: string; description: string; schema: Record<string, unknown> }) {
  const cfg = await loadAiConfig(orgId, userId);
  if (!cfg) return { unavailable: true as const };
  try {
    const { step } = await runReliably(cfg, system, [{ role: "user", text: prompt }], [tool]);
    const call = step.toolCalls.find((c) => c.name === tool.name);
    if (call) return { args: call.args };
    const json = step.text.match(/\{[\s\S]*\}/)?.[0];
    if (json) return { args: JSON.parse(json) as Record<string, unknown> };
    return { error: "The AI didn't return a usable answer. Try again." };
  } catch (e) {
    return { error: e instanceof ProviderError ? e.message : "The AI request failed. Try again." };
  }
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

export async function aiAvailableAction() {
  const session = await requireUser();
  const cfg = await loadAiConfig(session.org.id, session.user.id);
  return !!cfg;
}

/** Match columns the rules couldn't place confidently. */
export async function aiMapColumnsAction(headers: string[], sample: string[][]): Promise<{ mapping?: Field[]; unavailable?: boolean; error?: string }> {
  const session = await requireUser();
  const cols = headers.slice(0, 60).map((h, i) => ({
    index: i,
    header: clip(h || "(no heading)", 60),
    examples: sample.slice(0, 5).map((r) => clip(r[i] ?? "", 60)).filter(Boolean),
  }));
  const res = await askAi(
    session.org.id,
    session.user.id,
    "You match spreadsheet columns from real estate lead lists (Dubai/UAE brokerages, portal exports, other CRMs) to CRM fields. " +
      "Fields: name, firstName, lastName, phone, email, purpose (buy/rent/sell/let), propertyType, bedrooms, area (community/location), " +
      "budget (a price or range in one column), budgetMin, budgetMax, source (where the lead came from), status (pipeline stage), agent (who it is assigned to), " +
      "createdAt (date received), externalRef (an id or reference), notes (useful free text worth keeping), ignore (empty, internal or useless). " +
      "Judge by the examples as well as the heading. Use each field at most once, except phone and notes.",
    `Columns:\n${JSON.stringify(cols)}`,
    {
      name: "set_mapping",
      description: "Save the field for every column.",
      schema: {
        type: "object",
        properties: {
          columns: {
            type: "array",
            items: { type: "object", properties: { index: { type: "integer" }, field: { type: "string", enum: FIELD_KEYS } }, required: ["index", "field"] },
          },
        },
        required: ["columns"],
      },
    },
  );
  if ("unavailable" in res) return { unavailable: true };
  if ("error" in res) return { error: res.error };
  const parsed = z.object({ columns: z.array(z.object({ index: z.number().int(), field: z.enum(FIELD_KEYS as [Field, ...Field[]]) })) }).safeParse(res.args);
  if (!parsed.success) return { error: "The AI's answer wasn't in the expected format. Try again." };
  const mapping: Field[] = headers.map(() => "notes");
  for (const c of parsed.data.columns) if (c.index >= 0 && c.index < headers.length) mapping[c.index] = c.field;
  return { mapping };
}

const AiRow = z.object({
  line: z.number().int(),
  name: z.string().nullish(),
  purpose: z.enum(schema.purposeEnum.enumValues).nullish(),
  propertyType: z.string().nullish(),
  bedrooms: z.number().int().min(0).max(20).nullish(),
  area: z.string().nullish(),
  budgetMin: z.number().int().min(0).max(2_000_000_000).nullish(),
  budgetMax: z.number().int().min(0).max(2_000_000_000).nullish(),
  source: z.enum(schema.leadSourceEnum.enumValues).nullish(),
  status: z.enum(schema.leadStatusEnum.enumValues).nullish(),
  summary: z.string().nullish(),
});
export type AiPatch = z.infer<typeof AiRow>;

/** Pull structured details out of free text ("2BR in Marina around 1.8M, PF lead, called twice"). */
export async function aiTidyRowsAction(rows: { line: number; cells: Record<string, string> }[]): Promise<{ rows?: AiPatch[]; unavailable?: boolean; error?: string }> {
  const session = await requireUser();
  const batch = rows.slice(0, 40).map((r) => ({
    line: r.line,
    cells: Object.fromEntries(Object.entries(r.cells).slice(0, 30).map(([k, v]) => [clip(k, 40), clip(String(v), 300)])),
  }));
  const res = await askAi(
    session.org.id,
    session.user.id,
    `You tidy real estate leads for a ${session.org.currency === "USD" ? "" : "UAE "}brokerage CRM. For each row, read every cell and extract what is stated or clearly implied: ` +
      "the person's proper name (fix casing; leave out titles like Mr; null if there is no real name), purpose (buy, rent, sell or let), propertyType (Apartment, Villa, Townhouse, Penthouse, Studio, Plot, Office, Retail or another short type), " +
      `bedrooms (studio = 0), area (the community, e.g. Dubai Marina, JVC → Jumeirah Village Circle), budgetMin/budgetMax as whole numbers in ${session.org.currency} (1.5M = 1500000; one figure is budgetMax), ` +
      "source (property_finder, bayut, dubizzle, meta, facebook, instagram, google, tiktok, linkedin, website, google_form, whatsapp, email, qr_code, referral, walk_in, other) and status (new, contacted, qualified, viewing, negotiation, won, lost). " +
      "Also a one-line summary of the requirement and anything an agent should know. Never invent details: use null when something isn't there.",
    `Rows:\n${JSON.stringify(batch)}`,
    {
      name: "save_rows",
      description: "Save the cleaned details for every row, using the same line numbers.",
      schema: {
        type: "object",
        properties: {
          rows: {
            type: "array",
            items: {
              type: "object",
              properties: {
                line: { type: "integer" },
                name: { type: ["string", "null"] },
                purpose: { type: ["string", "null"], enum: [...schema.purposeEnum.enumValues, null] },
                propertyType: { type: ["string", "null"] },
                bedrooms: { type: ["integer", "null"] },
                area: { type: ["string", "null"] },
                budgetMin: { type: ["integer", "null"] },
                budgetMax: { type: ["integer", "null"] },
                source: { type: ["string", "null"], enum: [...schema.leadSourceEnum.enumValues, null] },
                status: { type: ["string", "null"], enum: [...schema.leadStatusEnum.enumValues, null] },
                summary: { type: ["string", "null"] },
              },
              required: ["line"],
            },
          },
        },
        required: ["rows"],
      },
    },
  );
  if ("unavailable" in res) return { unavailable: true };
  if ("error" in res) return { error: res.error };
  const list = Array.isArray((res.args as { rows?: unknown }).rows) ? ((res.args as { rows: unknown[] }).rows) : [];
  const lines = new Set(batch.map((r) => r.line));
  // Keep each row that validates; one bad row shouldn't throw away the batch.
  const out = list.flatMap((r) => {
    const p = AiRow.safeParse(r);
    return p.success && lines.has(p.data.line) ? [p.data] : [];
  });
  return { rows: out };
}

/* ---------- Google Sheets ---------- */

export async function fetchGoogleSheetAction(url: string): Promise<{ text?: string; error?: string }> {
  await requireUser();
  const m = url.trim().match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (!m) return { error: "Paste a Google Sheets link (it starts with https://docs.google.com/spreadsheets/d/…)." };
  const gid = url.match(/[#&?]gid=(\d+)/)?.[1];
  try {
    const res = await fetch(`https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ""}`, {
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.includes("text/csv")) {
      return { error: "We couldn't open that sheet. In Google Sheets, click Share → General access → Anyone with the link (Viewer), then try again. Or use File → Download → CSV and upload the file." };
    }
    const text = await res.text();
    if (text.length > 15 * 1024 * 1024) return { error: "That sheet is too big. Split it and import each part." };
    return { text };
  } catch {
    return { error: "Google Sheets didn't answer. Try again, or download the sheet as CSV and upload it." };
  }
}

/* ---------- existing leads ---------- */

/** Which phones/emails already belong to an open lead in this company. */
export async function existingContactsAction(phones: string[], emails: string[]): Promise<{ phones: string[]; emails: string[] }> {
  const session = await requireUser();
  const P = phones.slice(0, 6000).map((p) => normalizePhone(p)).filter((p): p is string => !!p);
  const E = emails.slice(0, 6000).map((e) => e.toLowerCase());
  if (!P.length && !E.length) return { phones: [], emails: [] };
  const L = schema.leads;
  const found = await db
    .select({ phone: L.phone, email: L.email })
    .from(L)
    .where(
      and(
        eq(L.orgId, session.org.id),
        notInArray(L.status, ["won", "lost"]),
        or(P.length ? inArray(L.phone, P) : sql`false`, E.length ? inArray(L.email, E) : sql`false`),
      ),
    );
  const ps = new Set(P);
  const es = new Set(E);
  return {
    phones: found.map((f) => f.phone).filter((p): p is string => !!p && ps.has(p)),
    emails: found.map((f) => f.email).filter((e): e is string => !!e && es.has(e)),
  };
}

/* ---------- import ---------- */

const optional = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
const Lead = z.object({
  line: z.number().int(),
  name: z.string().trim().min(1).max(120),
  phone: optional(40),
  email: z.string().trim().toLowerCase().email().max(200).nullish().catch(null).transform((v) => v || null),
  purpose: z.enum(schema.purposeEnum.enumValues),
  propertyType: optional(60),
  bedrooms: z.number().int().min(0).max(20).nullish(),
  area: optional(120),
  budgetMin: z.number().int().min(0).max(2_000_000_000).nullish(),
  budgetMax: z.number().int().min(0).max(2_000_000_000).nullish(),
  source: z.enum(schema.leadSourceEnum.enumValues),
  status: z.enum(schema.leadStatusEnum.enumValues),
  agent: optional(120),
  createdAt: z.iso.datetime().nullish(),
  externalRef: optional(120),
  notes: optional(4000),
});

const Options = z.object({
  importId: z.string().regex(/^[a-z0-9-]{8,40}$/),
  fileName: z.string().trim().max(120),
  /** "auto" round-robin, "me", "none", or an agent id. */
  assign: z.string(),
  useAgentColumn: z.boolean(),
  createTask: z.boolean(),
  skipExisting: z.boolean(),
});

export type ImportResult = { created: number; existing: number; failed: { line: number; error: string }[]; byAgent: Record<string, number> };

export async function importLeadsAction(rows: unknown[], options: z.input<typeof Options>): Promise<ImportResult> {
  const session = await requireUser();
  const opts = Options.parse(options);
  const manager = canManage(session.user.role);
  if (rows.length > 250) throw new Error("Too many rows in one batch");

  const team = await db
    .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email })
    .from(schema.users)
    .where(and(eq(schema.users.orgId, session.org.id), eq(schema.users.isActive, true), manager ? inTeam(session, schema.users.id) : undefined));
  const byKey = new Map<string, string>();
  const firstNames = new Map<string, string[]>();
  for (const u of team) {
    byKey.set(u.name.trim().toLowerCase(), u.id);
    byKey.set(u.email.toLowerCase(), u.id);
    const f = u.name.trim().split(/\s+/)[0].toLowerCase();
    firstNames.set(f, [...(firstNames.get(f) ?? []), u.id]);
  }
  const matchAgent = (raw: string | null) => {
    if (!raw) return null;
    const k = raw.trim().toLowerCase();
    const hit = byKey.get(k);
    if (hit) return hit;
    const f = firstNames.get(k.split(/\s+/)[0]);
    return f?.length === 1 ? f[0] : null;
  };

  // Agents import for themselves; managers choose.
  let fixed: string | null = null;
  let unassigned = false;
  if (!manager || opts.assign === "me") fixed = session.user.id;
  else if (opts.assign === "none") unassigned = true;
  else if (opts.assign !== "auto") {
    if (!team.some((u) => u.id === opts.assign)) throw new Error("Unknown agent");
    fixed = opts.assign;
  }

  const result: ImportResult = { created: 0, existing: 0, failed: [], byAgent: {} };
  for (const raw of rows) {
    const p = Lead.safeParse(raw);
    const line = typeof (raw as { line?: unknown })?.line === "number" ? (raw as { line: number }).line : 0;
    if (!p.success) {
      result.failed.push({ line, error: p.error.issues[0]?.message ?? "Invalid row" });
      continue;
    }
    const l = p.data;
    if (!normalizePhone(l.phone) && !l.email) {
      result.failed.push({ line, error: "No valid phone or email" });
      continue;
    }
    const assignedToId = (manager && opts.useAgentColumn ? matchAgent(l.agent) : null) ?? fixed;
    const message = [l.agent && manager && opts.useAgentColumn && !matchAgent(l.agent) ? `Agent in sheet: ${l.agent}` : null, l.notes].filter(Boolean).join("\n") || null;
    try {
      const r = await ingestLead(
        db,
        session.org.id,
        {
          name: l.name,
          phone: l.phone,
          email: l.email,
          source: l.source,
          purpose: l.purpose,
          propertyType: l.propertyType,
          area: l.area,
          bedrooms: l.bedrooms ?? null,
          budgetMin: l.budgetMin ?? null,
          budgetMax: l.budgetMax ?? null,
          message,
          externalRef: l.externalRef,
          assignedToId,
          status: l.status,
          createdAt: l.createdAt ? new Date(l.createdAt) : null,
        },
        session.user.id,
        { importId: opts.importId, fileName: opts.fileName || "spreadsheet", unassigned, createTask: opts.createTask, skipExisting: opts.skipExisting },
      );
      if (r.duplicate) result.existing++;
      else {
        result.created++;
        const k = r.assignedToId ?? "none";
        result.byAgent[k] = (result.byAgent[k] ?? 0) + 1;
      }
    } catch {
      result.failed.push({ line, error: "Couldn't save this row" });
    }
  }
  return result;
}

/** After the last batch: one notification per agent instead of one per lead. */
export async function finishImportAction(importId: string, fileName: string, byAgent: Record<string, number>) {
  const session = await requireUser();
  if (!/^[a-z0-9-]{8,40}$/.test(importId)) return;
  const ids = Object.keys(byAgent).filter((id) => id !== "none" && id !== session.user.id && z.uuid().safeParse(id).success);
  if (ids.length) {
    const team = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(and(eq(schema.users.orgId, session.org.id), inArray(schema.users.id, ids)));
    if (team.length) {
      await db.insert(schema.notifications).values(
        team.map((u) => {
          const n = Math.max(0, Math.floor(Number(byAgent[u.id]) || 0));
          return {
            orgId: session.org.id,
            userId: u.id,
            type: "new_lead" as const,
            title: `${session.user.name} imported ${n} ${n === 1 ? "lead" : "leads"} for you`,
            body: `From ${fileName.slice(0, 80) || "a spreadsheet"}. They're in your Leads list.`,
          };
        }),
      );
    }
  }
  revalidatePath("/leads");
  revalidatePath("/dashboard");
}
