/** What the leads page is showing, as it appears in the address bar. Shared by the page, saved views and the export. */
import { SOURCE_LABELS, STATUS_LABELS } from "./labels.ts";
import type { LeadSource, LeadStatus } from "@/server/db/schema";

/** Ready-made views every company has. */
export const QUICK_VIEWS = {
  all: "All leads",
  uncalled: "Not called yet",
  hot: "Hot",
  quiet: "No activity in 3 days",
  closing: "Close to closing",
  unassigned: "Unassigned",
} as const;
export type QuickView = keyof typeof QUICK_VIEWS;

/** Where leads come from, grouped the way a Dubai brokerage thinks about it. Several can be picked at once. */
export const CHANNELS: { key: string; label: string; sources: LeadSource[] }[] = [
  { key: "whatsapp", label: "WhatsApp", sources: ["whatsapp"] },
  { key: "instagram", label: "Instagram", sources: ["instagram"] },
  { key: "portals", label: "Portals", sources: ["property_finder", "bayut", "dubizzle"] },
  { key: "social", label: "Meta & social ads", sources: ["meta", "facebook", "tiktok", "linkedin"] },
  { key: "google", label: "Google", sources: ["google", "google_form"] },
  { key: "direct", label: "Website & direct", sources: ["website", "referral", "walk_in", "qr_code", "email", "other"] },
];

/** Lead temperature from the score: hot 80+, warm 60–79, cool under 60. */
export const TEMPS = { hot: "Hot (80+)", warm: "Warm (60–79)", cool: "Cool (under 60)" } as const;
export type Temp = keyof typeof TEMPS;

export const SORTS = { activity: "Last activity", created: "Newest", score: "Score", budget: "Budget", name: "Name" } as const;
export type SortKey = keyof typeof SORTS;

export type LeadQuery = {
  q: string;
  view: QuickView;
  status: LeadStatus | "";
  source: LeadSource | "";
  /** Channel keys from CHANNELS; empty means every source. */
  from: string[];
  temp: Temp | "";
  agent: string;
  sort: SortKey;
  dir: "asc" | "desc";
  layout: "table" | "board";
  page: number;
};

export const DEFAULT_QUERY: LeadQuery = { q: "", view: "all", status: "", source: "", from: [], temp: "", agent: "", sort: "activity", dir: "desc", layout: "table", page: 1 };

const pick = <T extends string>(allowed: object, v: unknown, otherwise: T): T => (typeof v === "string" && Object.hasOwn(allowed, v) ? (v as T) : otherwise);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseLeadQuery(sp: Record<string, string | string[] | undefined>): LeadQuery {
  const page = Number(sp.page);
  // The filter bar's sort menu sends "order=score:desc"; column headers send sort and dir.
  const [oSort, oDir] = typeof sp.order === "string" ? sp.order.split(":") : [];
  if (oSort) sp = { ...sp, sort: oSort, dir: oDir };
  const sort = pick<SortKey>(SORTS, sp.sort, "activity");
  return {
    q: typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "",
    view: pick<QuickView>(QUICK_VIEWS, sp.view, "all"),
    status: pick<LeadStatus | "">(STATUS_LABELS, sp.status, ""),
    source: pick<LeadSource | "">(SOURCE_LABELS, sp.source, ""),
    from: typeof sp.from === "string" ? CHANNELS.map((c) => c.key).filter((k) => (sp.from as string).split(",").includes(k)) : [],
    temp: pick<Temp | "">(TEMPS, sp.temp, ""),
    agent: typeof sp.agent === "string" && UUID.test(sp.agent) ? sp.agent : "",
    sort,
    dir: sp.dir === "asc" || sp.dir === "desc" ? sp.dir : sort === "name" ? "asc" : "desc",
    layout: sp.layout === "board" ? "board" : "table",
    page: Number.isInteger(page) && page > 1 && page < 10_000 ? page : 1,
  };
}

/** Only what differs from the plain page, so addresses stay short. Changing anything starts at page 1. */
export function leadParams(query: LeadQuery, change: Partial<LeadQuery> = {}): string {
  const next = { ...query, page: 1, ...change };
  const out = new URLSearchParams();
  for (const key of Object.keys(DEFAULT_QUERY) as (keyof LeadQuery)[]) {
    if (key === "from") { if (next.from.length) out.set("from", next.from.join(",")); continue; }
    if (key === "dir" ? next.dir !== (next.sort === "name" ? "asc" : "desc") : next[key] !== DEFAULT_QUERY[key]) out.set(key, String(next[key]));
  }
  return out.toString();
}

export const leadHref = (query: LeadQuery, change: Partial<LeadQuery> = {}) => {
  const p = leadParams(query, change);
  return p ? `/leads?${p}` : "/leads";
};
