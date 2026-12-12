// A company's own board columns: the lead board in the CRM and the pipeline in Engage.
//
// Every lead keeps one of the fixed statuses (reports, rotation and scoring rely on them).
// A company can rename, recolour, reorder and hide those columns, and add its own columns,
// each of which "counts as" one status: a lead in "Cheque collected" is still "Negotiation"
// in every report. Hidden columns keep their leads; they show in the table view.

export const CRM_BASES = ["new", "contacted", "qualified", "viewing", "negotiation", "won", "lost"] as const;
export const ENGAGE_BASES = ["new", "qualified", "hot", "won", "lost"] as const;
export type BoardKind = "crm" | "engage";

export const TONES = ["slate", "blue", "amber", "green", "coral", "violet", "pink"] as const;
export type Tone = (typeof TONES)[number];

export type Stage = {
  /** A base status, or "c_…" for a column the company added. */
  key: string;
  label: string;
  /** The status a lead in this column has. For a base column, its own key. */
  base: string;
  tone: Tone;
  hidden?: boolean;
};
export type Boards = Partial<Record<BoardKind, Stage[]>>;

export const TONE_STYLES: Record<Tone, { chip: string; dot: string; swatch: string }> = {
  slate: { chip: "bg-slate-100 text-slate-600", dot: "bg-slate-400", swatch: "#94a3b8" },
  blue: { chip: "bg-stage-new text-[#1d4f91]", dot: "bg-[#3b82f6]", swatch: "#3b82f6" },
  amber: { chip: "bg-stage-follow text-[#7a5600]", dot: "bg-amber-400", swatch: "#f59e0b" },
  green: { chip: "bg-stage-qualified text-[#11693f]", dot: "bg-emerald-500", swatch: "#10b981" },
  coral: { chip: "bg-stage-proposal text-coral-dark", dot: "bg-coral", swatch: "#ff7b5c" },
  violet: { chip: "bg-stage-won text-violet", dot: "bg-violet", swatch: "#5b3df5" },
  pink: { chip: "bg-pink-100 text-pink-700", dot: "bg-pink-500", swatch: "#ec4899" },
};

const s = (key: string, label: string, tone: Tone, base = key): Stage => ({ key, label, base, tone });

export const BASE_LABELS: Record<BoardKind, Record<string, string>> = {
  crm: { new: "New", contacted: "Contacted", qualified: "Qualified", viewing: "Viewing", negotiation: "Negotiation", won: "Won", lost: "Lost" },
  engage: { new: "New", qualified: "Qualified", hot: "Hot", won: "Won", lost: "Lost" },
};

export const TEMPLATES: Record<BoardKind, { id: string; name: string; hint: string; stages: Stage[] }[]> = {
  crm: [
    {
      id: "sales",
      name: "Sales (default)",
      hint: "Buyers and sellers, from first call to deal.",
      stages: [s("new", "New", "blue"), s("contacted", "Contacted", "amber"), s("qualified", "Qualified", "green"), s("viewing", "Viewing", "green"), s("negotiation", "Negotiation", "coral"), s("won", "Won", "violet"), s("lost", "Lost", "slate")],
    },
    {
      id: "rentals",
      name: "Rentals",
      hint: "Tenants and landlords: viewing, offer, cheques, keys.",
      stages: [
        s("new", "New", "blue"), s("contacted", "Contacted", "amber"), s("viewing", "Viewing booked", "green"),
        s("negotiation", "Offer made", "coral"), s("c_cheques", "Cheques & contract", "pink", "negotiation"),
        s("won", "Moved in", "violet"), s("lost", "Lost", "slate"), { ...s("qualified", "Qualified", "green"), hidden: true },
      ],
    },
    {
      id: "offplan",
      name: "Off-plan",
      hint: "Launches: sales centre visit, EOI, booking, SPA.",
      stages: [
        s("new", "New", "blue"), s("contacted", "Contacted", "amber"), s("qualified", "Qualified", "green"),
        s("viewing", "Sales centre visit", "green"), s("c_eoi", "EOI paid", "coral", "negotiation"),
        s("negotiation", "Booking form", "coral"), s("won", "SPA signed", "violet"), s("lost", "Lost", "slate"),
      ],
    },
  ],
  engage: [
    {
      id: "chats",
      name: "Chats (default)",
      hint: "Every chat, scored by the AI agent.",
      stages: [s("new", "New", "slate"), s("qualified", "Qualified", "blue"), s("hot", "Hot", "coral"), s("won", "Won", "green"), s("lost", "Lost", "slate")],
    },
    {
      id: "property",
      name: "Property enquiries",
      hint: "Qualified, viewing booked, offer, closed.",
      stages: [
        s("new", "New", "slate"), s("qualified", "Qualified", "blue"), s("c_viewing", "Viewing booked", "green", "qualified"),
        s("hot", "Offer", "coral"), s("won", "Closed", "violet"), s("lost", "Lost", "slate"),
      ],
    },
  ],
};

/** The company's columns, made whole: every base status appears exactly once, custom columns need a real base. */
export function boardStages(boards: Boards | null | undefined, kind: BoardKind): Stage[] {
  const bases: readonly string[] = kind === "crm" ? CRM_BASES : ENGAGE_BASES;
  const saved = boards?.[kind];
  const list = saved?.length ? saved : TEMPLATES[kind][0].stages;
  const out: Stage[] = [];
  const seen = new Set<string>();
  for (const st of list) {
    if (!st || typeof st.key !== "string" || seen.has(st.key)) continue;
    const isBase = bases.includes(st.key);
    if (!isBase && (!st.key.startsWith("c_") || !bases.includes(st.base))) continue;
    seen.add(st.key);
    out.push({
      key: st.key,
      label: String(st.label || BASE_LABELS[kind][st.key] || "Stage").slice(0, 40),
      base: isBase ? st.key : st.base,
      tone: (TONES as readonly string[]).includes(st.tone) ? st.tone : "slate",
      ...(st.hidden && st.key !== "new" ? { hidden: true } : {}),
    });
  }
  // A base status missing from the saved list comes back, hidden, so no lead is ever lost.
  for (const b of bases) if (!seen.has(b)) out.push({ ...TEMPLATES[kind][0].stages.find((x) => x.key === b)!, hidden: true });
  return out;
}

/** The column a lead shows in: its own column if that still exists and matches its status, else its status's column. */
export function columnOf(stages: Stage[], status: string, stage: string | null | undefined): string {
  if (stage) {
    const c = stages.find((x) => x.key === stage);
    if (c && c.base === status) return c.key;
  }
  return status;
}

/** The name the company gave a status (for badges and menus). */
export function stageLabel(stages: Stage[], key: string): string {
  return stages.find((x) => x.key === key)?.label ?? key;
}

export const newStageKey = () => `c_${Math.random().toString(36).slice(2, 8)}`;
