/**
 * Demo data for one company, added on top of what is there (nothing is deleted).
 * Everything it adds is tagged, so it can be taken out again:
 *
 *   node --env-file=.env.local --experimental-strip-types scripts/demo-data.ts "Company name"
 *   node --env-file=.env.local --experimental-strip-types scripts/demo-data.ts "Company name" --remove
 *
 * Tags: leads.external_ref "demo:…", listings.ref "DEMO-…", deals/projects text starting "Demo data",
 * attendance at the marker point 25.0800, 55.1400. Tasks, activities and notifications go with their leads.
 */
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq, inArray, like } from "drizzle-orm";
import * as schema from "../src/server/db/schema.ts";

const [orgName, flag] = process.argv.slice(2);
if (!orgName) throw new Error('Give the company name: scripts/demo-data.ts "Company name" [--remove]');
const client = postgres(process.env.DATABASE_URL!, { max: 1 });
const db = drizzle(client, { schema });
const TAG = "Demo data";
const MARK = { lat: 25.08, lng: 55.14 };

const [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.name, orgName));
if (!org) throw new Error(`No company called "${orgName}"`);

async function remove() {
  const o = org.id;
  const leads = await db.delete(schema.leads).where(and(eq(schema.leads.orgId, o), like(schema.leads.externalRef, "demo:%"))).returning({ id: schema.leads.id });
  const deals = await db.delete(schema.deals).where(and(eq(schema.deals.orgId, o), like(schema.deals.notes, `${TAG}%`))).returning({ id: schema.deals.id });
  const listings = await db.delete(schema.listings).where(and(eq(schema.listings.orgId, o), like(schema.listings.ref, "DEMO-%"))).returning({ id: schema.listings.id });
  const projects = await db.delete(schema.projects).where(and(eq(schema.projects.orgId, o), like(schema.projects.description, `${TAG}%`))).returning({ id: schema.projects.id });
  const att = await db.delete(schema.attendance).where(and(eq(schema.attendance.orgId, o), eq(schema.attendance.lat, MARK.lat), eq(schema.attendance.lng, MARK.lng))).returning({ id: schema.attendance.id });
  console.log(`Removed: ${leads.length} leads, ${deals.length} deals, ${listings.length} listings, ${projects.length} projects, ${att.length} attendance days.`);
}

if (flag === "--remove") {
  await remove();
  await client.end();
  process.exit(0);
}

const [existing] = await db.select({ id: schema.leads.id }).from(schema.leads).where(and(eq(schema.leads.orgId, org.id), like(schema.leads.externalRef, "demo:%"))).limit(1);
if (existing) throw new Error("Demo data is already there. Run with --remove first to start again.");

const users = await db.select().from(schema.users).where(and(eq(schema.users.orgId, org.id), eq(schema.users.isActive, true)));
if (!users.length) throw new Error("The company has no active users.");
const owner = users.find((u) => u.role === "owner") ?? users[0];
const agents = users.filter((u) => u.role === "agent").length ? users.filter((u) => u.role === "agent") : users;

// A fixed pseudo-random sequence, so the data looks the same every time.
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const now = Date.now();
const H = 3_600_000, D = 24 * H;
const ago = (ms: number) => new Date(now - ms);

const FIRST = ["Ahmed", "Fatima", "Omar", "Layla", "Rashid", "Mariam", "Yousef", "Noura", "Karim", "Hana", "Daniel", "Sophie", "Raj", "Priya", "Ivan", "Elena", "Chen", "Mei", "James", "Aisha", "Tariq", "Sara", "Hassan", "Olga", "Arjun", "Leila", "Marco", "Nadia", "Victor", "Zara", "Khalid", "Emma", "Sameer", "Ines", "Faisal", "Anya", "Bilal", "Clara", "Mohammed", "Dina"];
const LAST = ["Al Marri", "Haddad", "Khan", "Rahman", "Petrova", "Fernandes", "Sharma", "Wang", "Smith", "Al Hashimi", "Nasser", "Ivanova", "Kapoor", "Rossi", "Yilmaz", "Mansour", "Novak", "Patel", "Hughes", "Saleh"];
const AREAS = ["Dubai Marina", "Downtown Dubai", "JVC", "Palm Jumeirah", "Business Bay", "Dubai Hills Estate", "JLT", "Arabian Ranches", "Dubai Creek Harbour", "Al Furjan"];
const TYPES = ["Apartment", "Apartment", "Apartment", "Villa", "Townhouse", "Penthouse"];
const SOURCES: schema.LeadSource[] = ["property_finder", "property_finder", "bayut", "bayut", "dubizzle", "meta", "meta", "instagram", "google", "google", "website", "whatsapp", "whatsapp", "referral", "walk_in", "tiktok", "google_form"];
const MESSAGES = [
  "Hi, is this still available? Looking to move in next month.",
  "Interested in a 2 bedroom with a sea view. What's the service charge?",
  "Can I book a viewing this weekend?",
  "Looking for an investment unit with good rental yield.",
  "Is the price negotiable? Cash buyer.",
  "Do you have anything with a payment plan?",
  "Moving from London in March, family of four, need a villa near schools.",
  "Saw your ad on Instagram. Send me the floor plans please.",
];
const PLAN: { status: schema.LeadStatus; n: number }[] = [
  { status: "new", n: 9 }, { status: "contacted", n: 8 }, { status: "qualified", n: 7 }, { status: "viewing", n: 6 },
  { status: "negotiation", n: 5 }, { status: "won", n: 4 }, { status: "lost", n: 5 },
];
const LOST: schema.LostReason[] = schema.lostReasonEnum.enumValues;

const leadRows: (typeof schema.leads.$inferInsert)[] = [];
let i = 0;
for (const p of PLAN) {
  for (let k = 0; k < p.n; k++, i++) {
    const purpose: schema.Purpose = rnd() < 0.25 ? "rent" : "buy";
    const bedrooms = Math.floor(rnd() * 4) + (rnd() < 0.15 ? 0 : 1);
    const type = bedrooms >= 3 && rnd() < 0.5 ? pick(["Villa", "Townhouse"]) : pick(TYPES);
    const budget = purpose === "rent" ? Math.round((60 + rnd() * 240) / 5) * 5000 : Math.round((8 + rnd() * 72) / 2) * 100_000;
    const created = ago(p.status === "new" ? rnd() * 2 * D : (3 + rnd() * 55) * D);
    const lastAct = new Date(Math.min(now, created.getTime() + rnd() * (now - created.getTime())));
    const unassigned = p.status === "new" && k < 2;
    const pooled = p.status === "new" && k === 2;
    const assigned = unassigned || pooled ? null : pick(agents).id;
    leadRows.push({
      orgId: org.id,
      name: `${FIRST[i % FIRST.length]} ${pick(LAST)}`,
      phone: `9715${pick(["0", "2", "5", "6", "8"])}${String(1_000_000 + Math.floor(rnd() * 8_999_999))}`,
      email: rnd() < 0.6 ? `${FIRST[i % FIRST.length].toLowerCase()}.${i}@example.com` : null,
      source: pick(SOURCES),
      status: p.status,
      lostReason: p.status === "lost" ? pick(LOST) : null,
      purpose,
      propertyType: type,
      area: pick(AREAS),
      bedrooms,
      budgetMin: rnd() < 0.4 ? Math.round(budget * 0.8) : null,
      budgetMax: budget,
      message: pick(MESSAGES),
      externalRef: `demo:${i}`,
      score: p.status === "won" ? 90 : Math.min(98, Math.round(25 + rnd() * 50 + (p.status === "negotiation" ? 20 : p.status === "viewing" ? 12 : 0))),
      assignedToId: assigned,
      assignedAt: assigned ? new Date(created.getTime() + 2 * 60_000) : null,
      pooledAt: pooled ? ago(3 * H) : null,
      rotationDone: true,
      firstResponseAt: p.status === "new" ? null : new Date(created.getTime() + (5 + rnd() * 90) * 60_000),
      lastActivityAt: p.status === "contacted" && k < 3 ? ago((4 + rnd() * 6) * D) : lastAct,
      createdAt: created,
      updatedAt: lastAct,
    });
  }
}
const leads = await db.insert(schema.leads).values(leadRows).returning();
console.log(`Leads: ${leads.length}`);

// ---- Timelines ----
const acts: (typeof schema.activities.$inferInsert)[] = [];
const ORDER: schema.LeadStatus[] = ["new", "contacted", "qualified", "viewing", "negotiation", "won"];
for (const l of leads) {
  const by = l.assignedToId ?? owner.id;
  const t0 = l.createdAt.getTime();
  const span = Math.max(H, l.lastActivityAt.getTime() - t0);
  acts.push({ orgId: org.id, leadId: l.id, type: "created", body: l.message, meta: { source: l.source }, createdAt: l.createdAt });
  if (l.assignedToId) acts.push({ orgId: org.id, leadId: l.id, type: "assignment", meta: { toUserId: l.assignedToId, auto: true }, createdAt: new Date(t0 + 2 * 60_000) });
  if (l.status === "new") continue;
  const steps = l.status === "lost" ? ORDER.slice(0, 1 + Math.floor(rnd() * 3)) : ORDER.slice(0, ORDER.indexOf(l.status) + 1);
  const at = (f: number) => new Date(t0 + span * f);
  acts.push({ orgId: org.id, leadId: l.id, userId: by, type: "call", body: pick(["Spoke for 6 minutes. Wants to see options this week.", "No answer, left a voicemail and sent WhatsApp.", "Confirmed budget and preferred area. Mortgage pre-approved."]), meta: { outcome: "connected", direction: "outgoing", minutes: 4 + Math.floor(rnd() * 8) }, createdAt: at(0.1) });
  acts.push({ orgId: org.id, leadId: l.id, userId: by, type: "whatsapp", body: pick(["Sent 3 listings that match.", "Shared floor plans and payment plan.", "Sent location pin for the viewing."]), createdAt: at(0.25) });
  for (let s = 1; s < steps.length; s++) acts.push({ orgId: org.id, leadId: l.id, userId: by, type: "status_change", meta: { from: steps[s - 1], to: steps[s] }, createdAt: at(0.3 + (0.6 * s) / steps.length) });
  if (["viewing", "negotiation", "won"].includes(l.status)) acts.push({ orgId: org.id, leadId: l.id, userId: by, type: "viewing", body: `Viewing done in ${l.area}. Liked the layout, asked about parking.`, createdAt: at(0.6) });
  if (l.status === "lost") acts.push({ orgId: org.id, leadId: l.id, userId: by, type: "status_change", meta: { from: steps[steps.length - 1], to: "lost", lostReason: l.lostReason }, createdAt: at(0.95) });
  if (rnd() < 0.5) acts.push({ orgId: org.id, leadId: l.id, userId: by, type: "note", body: pick(["Prefers calls after 6pm.", "Relocating with company, HR pays the agency fee.", "Comparing with two other agencies, move fast.", "Wants high floor, no west-facing."]), createdAt: at(0.5) });
}
await db.insert(schema.activities).values(acts);
console.log(`Timeline entries: ${acts.length}`);

// ---- Tasks: overdue, today, coming up, done ----
const open = leads.filter((l) => !["won", "lost"].includes(l.status) && l.assignedToId);
const TT: { type: schema.TaskType; title: (n: string) => string }[] = [
  { type: "call", title: (n) => `Call ${n} back` },
  { type: "site_visit", title: (n) => `Site visit with ${n}` },
  { type: "meeting", title: (n) => `Meeting with ${n} at the office` },
  { type: "follow_up", title: (n) => `Send ${n} new options` },
  { type: "callback", title: (n) => `${n} asked for a call back` },
];
const tasks: (typeof schema.tasks.$inferInsert)[] = open.slice(0, 22).map((l, k) => {
  const tt = TT[k % TT.length];
  const when = k < 4 ? -(1 + rnd() * 48) * H : k < 9 ? (1 + rnd() * 7) * H : k < 18 ? (1 + rnd() * 6) * D : -(2 + rnd() * 10) * D;
  const done = k >= 18;
  return {
    orgId: org.id, leadId: l.id, assignedToId: l.assignedToId, title: tt.title(l.name.split(" ")[0]), type: tt.type,
    dueAt: new Date(now + when), priority: pick(["high", "medium", "low"] as const), done, completedAt: done ? new Date(now + when + H) : null,
  };
});
await db.insert(schema.tasks).values(tasks);
console.log(`Tasks: ${tasks.length}`);

// ---- Projects and units (off-plan) ----
const PROJECTS = [
  { name: "Marina Crest Residences", developer: "Demo Developer One", area: "Dubai Marina", status: "off_plan" as const, handover: "Q4 2028", paymentPlan: "60/40", startingPrice: 1_450_000 },
  { name: "Creekside Gardens", developer: "Demo Developer Two", area: "Dubai Creek Harbour", status: "under_construction" as const, handover: "Q2 2027", paymentPlan: "70/30", startingPrice: 1_850_000 },
  { name: "Hills Park Villas", developer: "Demo Developer Three", area: "Dubai Hills Estate", status: "ready" as const, handover: "Ready", paymentPlan: "Cash or mortgage", startingPrice: 4_200_000 },
];
const projects = await db.insert(schema.projects).values(PROJECTS.map((p) => ({ ...p, orgId: org.id, description: `${TAG}: ${p.name}, ${p.area}. Pool, gym, kids' play area, 5 minutes to the metro.` }))).returning();
const units: (typeof schema.units.$inferInsert)[] = [];
for (const p of projects) {
  for (let u = 0; u < 8; u++) {
    const br = p.name.includes("Villas") ? 3 + (u % 3) : u % 4;
    units.push({ orgId: org.id, projectId: p.id, unitNo: `${p.name.includes("Villas") ? "V" : ""}${(u + 1) * 101}`, unitType: br === 0 ? "Studio" : p.name.includes("Villas") ? "Villa" : "Apartment", bedrooms: br, sizeSqft: br === 0 ? 450 : 700 + br * 450, price: (p.startingPrice ?? 1_000_000) + br * 650_000 + u * 40_000, status: u < 2 ? "sold" : u < 4 ? "reserved" : "available" });
  }
}
await db.insert(schema.units).values(units);
console.log(`Projects: ${projects.length}, units: ${units.length}`);

// ---- Listings ----
const LISTINGS = [
  ["2BR with full sea view, high floor", "sale", "live", "Apartment", "Dubai Marina", "Marina Gate", 2, 3, 1350, 2_950_000],
  ["Upgraded 3BR villa, private garden", "sale", "live", "Villa", "Arabian Ranches", "Saheel", 3, 4, 3100, 5_400_000],
  ["Studio, rented till June, 7% yield", "sale", "live", "Apartment", "JVC", "Bloom Towers", 0, 1, 460, 620_000],
  ["Burj view 1BR, fully furnished", "rent", "live", "Apartment", "Downtown Dubai", "Boulevard Heights", 1, 2, 820, 140_000],
  ["Penthouse, private pool", "sale", "reserved", "Penthouse", "Palm Jumeirah", "Oceana", 4, 5, 5200, 18_500_000],
  ["Corner 4BR townhouse near park", "sale", "live", "Townhouse", "Dubai Hills Estate", "Maple 2", 4, 4, 2600, 4_100_000],
  ["Canal view 2BR, chiller free", "rent", "live", "Apartment", "Business Bay", "Executive Towers", 2, 2, 1180, 165_000],
  ["Family 3BR, 4 cheques", "rent", "rented", "Apartment", "JLT", "Lake Terrace", 3, 3, 1700, 175_000],
  ["Off-plan 1BR, 1% monthly plan", "sale", "live", "Apartment", "Dubai Creek Harbour", "Creekside Gardens", 1, 1, 740, 1_390_000],
  ["Garden villa, single row", "sale", "sold", "Villa", "Al Furjan", "Quortaj", 4, 5, 3400, 4_650_000],
  ["Investor deal: 2BR below market", "sale", "draft", "Apartment", "JVC", "Belgravia", 2, 2, 1100, 1_150_000],
  ["Beach access 1BR, vacant", "rent", "live", "Apartment", "Dubai Marina", "Jumeirah Beach Residence", 1, 2, 900, 125_000],
] as const;
const listings = await db.insert(schema.listings).values(LISTINGS.map((x, k) => ({
  orgId: org.id, ref: `DEMO-${String(k + 1).padStart(3, "0")}`, title: x[0], purpose: x[1], status: x[2], propertyType: x[3], area: x[4], building: x[5],
  bedrooms: x[6], bathrooms: x[7], sizeSqft: x[8], price: x[9], agentId: agents[k % agents.length].id,
  description: `${x[0]} in ${x[5]}, ${x[4]}. ${x[8]} sq ft. Close to the metro, shops and schools. Viewings any day.`,
  createdAt: ago((5 + k * 4) * D),
}))).returning();
console.log(`Listings: ${listings.length}`);

// ---- Deals: from won leads plus a few more ----
const won = leads.filter((l) => l.status === "won");
const DEALS: { lead?: (typeof leads)[number]; title: string; type: schema.DealType; stage: schema.DealStage; value: number; days: number; listing?: (typeof listings)[number]; project?: (typeof projects)[number] }[] = [
  { lead: won[0], title: "Marina Gate 2BR sale", type: "sale", stage: "collected", value: 2_900_000, days: 40, listing: listings[0] },
  { lead: won[1], title: "Creekside Gardens 1BR booking", type: "off_plan", stage: "invoiced", value: 1_390_000, days: 20, project: projects[1] },
  { lead: won[2], title: "Lake Terrace 3BR rental", type: "rent", stage: "collected", value: 175_000, days: 12, listing: listings[7] },
  { lead: won[3], title: "Quortaj villa sale", type: "sale", stage: "booked", value: 4_650_000, days: 4, listing: listings[9] },
  { title: "Marina Crest 2BR booking", type: "off_plan", stage: "booked", value: 2_750_000, days: 2, project: projects[0] },
  { title: "Executive Towers 2BR rental", type: "rent", stage: "cancelled", value: 165_000, days: 25, listing: listings[6] },
];
const deals = await db.insert(schema.deals).values(DEALS.map((d, k) => {
  const bps = d.type === "rent" ? 500 : 200;
  const booked = ago(d.days * D);
  return {
    orgId: org.id, leadId: d.lead?.id ?? null, agentId: d.lead?.assignedToId ?? agents[k % agents.length].id, listingId: d.listing?.id ?? null, projectId: d.project?.id ?? null,
    title: d.title, type: d.type, stage: d.stage, dealValue: d.value, commissionBps: bps, commission: Math.round((d.value * bps) / 10_000), agentSharePct: 50,
    invoiceNo: d.stage === "invoiced" || d.stage === "collected" ? `INV-DEMO-${100 + k}` : null, notes: `${TAG}.`,
    bookedAt: booked, invoicedAt: d.stage === "invoiced" || d.stage === "collected" ? new Date(booked.getTime() + 3 * D) : null, collectedAt: d.stage === "collected" ? new Date(booked.getTime() + 9 * D) : null,
  };
})).returning();
console.log(`Deals: ${deals.length}`);

// ---- Notifications ----
const notes = leads.filter((l) => l.status === "new" && l.assignedToId).slice(0, 4).map((l) => ({
  orgId: org.id, userId: l.assignedToId!, type: "new_lead" as const, leadId: l.id, title: `New lead from ${l.source.replace("_", " ")}: ${l.name}`, body: l.message,
}));
if (notes.length) await db.insert(schema.notifications).values(notes);

// ---- Attendance: the last two weeks, Monday to Saturday (today left for a real check-in) ----
const att: (typeof schema.attendance.$inferInsert)[] = [];
const dubaiDay = (ms: number) => new Date(ms + 4 * H).toISOString().slice(0, 10);
const taken = new Set((await db.select({ u: schema.attendance.userId, d: schema.attendance.workDate }).from(schema.attendance).where(inArray(schema.attendance.userId, users.map((u) => u.id)))).map((r) => `${r.u}${r.d}`));
for (const u of users) {
  for (let d = 14; d >= 1; d--) {
    const day = dubaiDay(now - d * D);
    if (new Date(`${day}T00:00:00Z`).getUTCDay() === 0 || taken.has(`${u.id}${day}`)) continue;
    const start = Date.parse(`${day}T00:00:00Z`) - 4 * H + (8.5 + rnd() * 1.5) * H;
    const missed = rnd() < 0.08;
    att.push({ orgId: org.id, userId: u.id, workDate: day, checkInAt: new Date(start), checkOutAt: missed ? null : new Date(start + (7.5 + rnd() * 2.5) * H), lat: MARK.lat, lng: MARK.lng });
  }
}
if (att.length) await db.insert(schema.attendance).values(att);
console.log(`Attendance days: ${att.length}`);

await client.end();
console.log(`Done. Demo data added to ${org.name}. Remove it any time with --remove.`);
