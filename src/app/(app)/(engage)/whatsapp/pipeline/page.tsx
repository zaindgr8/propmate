"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRemembered } from '@/engage/lib/remember';
import { ArrowRight, Bot, Columns3, Hand, Search } from "lucide-react";
import { api, displayName, timeAgo, useLive } from "@/engage/lib/whatsapp/client";
import type { Conversation, LeadStage } from "@/engage/lib/whatsapp/types";
import { Avatar, ScoreRing } from "@/engage/components/whatsapp/ui";
import { boardStages, TONE_STYLES, type Stage } from "@/lib/boards";
import { BoardEditor } from "@/components/board-editor";
import { saveBoardAction } from "@/app/(app)/board-actions";
import { moveCrmLeadAction, pipelineSetupAction, type CrmCard } from "./actions";

type Conv = Conversation & { sessionOpen: boolean };

/** Where a lead came from, grouped the way a Dubai brokerage thinks about it. */
const SOURCES = [
  { key: "all", label: "All sources" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "instagram", label: "Instagram" },
  { key: "portals", label: "Portals" },
  { key: "meta", label: "Meta & social ads" },
  { key: "google", label: "Google" },
  { key: "direct", label: "Website & direct" },
] as const;
type SourceKey = (typeof SOURCES)[number]["key"];
const groupOf = (src: string): Exclude<SourceKey, "all"> =>
  src === "whatsapp" ? "whatsapp"
  : ["property_finder", "bayut", "dubizzle"].includes(src) ? "portals"
  : ["meta", "facebook", "instagram", "tiktok", "linkedin"].includes(src) ? "meta"
  : ["google", "google_form"].includes(src) ? "google"
  : "direct";

const STAGE_TAG = "stage:";
type Item = { kind: "chat"; c: Conv; group: Exclude<SourceKey, "all">; column: string; score: number; at: string }
  | { kind: "crm"; l: CrmCard; group: Exclude<SourceKey, "all">; column: string; score: number; at: string };

export default function Pipeline() {
  const router = useRouter();
  const [convs, setConvs] = useRemembered<Conv[] | null>('whatsapppipeline:convs', null);
  const [setup, setSetup] = useState<{ stages: Stage[]; canEdit: boolean; crm: CrmCard[] | null } | null>(null);
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<SourceKey>("all");
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => api<Conv[]>("/api/whatsapp/conversations").then(setConvs).catch(() => {}), [setConvs]);
  const loadSetup = useCallback(() => pipelineSetupAction().then(setSetup).catch(() => setSetup((s) => s ?? { stages: boardStages(null, "engage"), canEdit: false, crm: null })), []);
  useEffect(() => { load(); loadSetup(); }, [load, loadSetup]);
  useLive((e) => { if (e.type === "conversation" || e.type === "message" || e.type === "poll") load(); });

  const stages = useMemo(() => setup?.stages ?? boardStages(null, "engage"), [setup]);
  const shown = stages.filter((s) => !s.hidden);
  const placeChat = useCallback((c: Conv) => {
    const own = c.tags.find((t) => t.startsWith(STAGE_TAG))?.slice(STAGE_TAG.length);
    const col = own ? stages.find((s) => s.key === own && s.base === c.lead!.stage) : null;
    return col ? col.key : c.lead!.stage;
  }, [stages]);

  const items = useMemo(() => {
    const q = query.toLowerCase().trim();
    const all: Item[] = [];
    for (const c of convs ?? []) {
      if (!c.lead) continue;
      if (q && !`${displayName(c)} ${c.phone} ${c.lead.company} ${c.lead.intent} ${c.lead.summary}`.toLowerCase().includes(q)) continue;
      all.push({ kind: "chat", c, group: c.channel === "instagram" ? "instagram" : "whatsapp", column: placeChat(c), score: c.lead.score, at: c.lastMessageAt });
    }
    for (const l of setup?.crm ?? []) {
      if (q && !`${l.name} ${l.phone} ${l.wants} ${l.sourceLabel}`.toLowerCase().includes(q)) continue;
      all.push({ kind: "crm", l, group: groupOf(l.source), column: l.column ?? l.base, score: l.score, at: l.at });
    }
    return all;
  }, [convs, setup, query, placeChat]);

  const counts = useMemo(() => {
    const n: Record<string, number> = { all: items.length };
    for (const it of items) n[it.group] = (n[it.group] ?? 0) + 1;
    return n;
  }, [items]);

  const columns = useMemo(() => {
    const cols: Record<string, Item[]> = Object.fromEntries(stages.map((s) => [s.key, [] as Item[]]));
    for (const it of items) if ((source === "all" || it.group === source) && cols[it.column]) cols[it.column].push(it);
    for (const k in cols) cols[k].sort((a, b) => b.score - a.score || b.at.localeCompare(a.at));
    return cols;
  }, [items, stages, source]);
  const unscored = (convs ?? []).filter((c) => !c.lead).length;

  const moveChat = async (id: string, key: string) => {
    const c = convs?.find((x) => x.id === id);
    const col = stages.find((s) => s.key === key);
    if (!c?.lead || !col || placeChat(c) === key) return;
    const stage = col.base as LeadStage;
    const tags = [...c.tags.filter((t) => !t.startsWith(STAGE_TAG)), ...(col.key !== col.base ? [STAGE_TAG + col.key] : [])];
    const closing = stage === "won" || stage === "lost";
    setConvs((cs) => cs?.map((x) => (x.id === id ? { ...x, tags, lead: { ...x.lead!, stage, stageLocked: true }, ...(closing ? { status: "resolved" as const } : {}) } : x)) ?? cs);
    await api(`/api/whatsapp/conversations/${encodeURIComponent(id)}`, { method: "PATCH", json: { tags, ...(c.lead.stage !== stage ? { lead: { stage } } : {}), ...(closing ? { status: "resolved" } : {}) } }).catch(() => load());
  };
  const moveCrm = async (id: string, key: string) => {
    const col = stages.find((s) => s.key === key);
    if (!col) return;
    setSetup((s) => s && { ...s, crm: s.crm?.map((l) => (l.id === id ? { ...l, base: col.base, column: col.key === col.base ? null : col.key } : l)) ?? null });
    const r = await moveCrmLeadAction(id, key).catch(() => ({ error: "failed" }));
    if (r.error) loadSetup();
  };
  const drop = (raw: string, key: string) => {
    if (raw.startsWith("crm:")) moveCrm(raw.slice(4), key);
    else if (raw) moveChat(raw, key);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-line bg-panel px-4 py-4 md:px-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Pipeline</h1>
          <p className="text-sm text-ink-2">{setup?.crm ? "Every lead in one place: chats, portals, ads and your website. Drag a card to change its stage." : "Every chat, scored by AI. Drag a card to change its stage."}</p>
        </div>
        <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
          {setup?.canEdit && (
            <button type="button" onClick={() => setEditing(true)} className="btn shrink-0 py-2 text-sm" title="Rename, reorder and add columns">
              <Columns3 size={15} /> Edit pipeline
            </button>
          )}
          <label className="relative w-full sm:w-64">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input className="input pl-9" placeholder="Filter leads" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </div>
      </div>

      {setup?.crm && (
        <div className="scroll-thin flex gap-1.5 overflow-x-auto border-b border-line bg-panel px-4 py-2 md:px-6" role="group" aria-label="Lead source">
          {SOURCES.map((s) => {
            const n = counts[s.key] ?? 0;
            if (s.key !== "all" && !n && source !== s.key) return null;
            return (
              <button key={s.key} type="button" onClick={() => setSource(s.key)} aria-pressed={source === s.key}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${source === s.key ? "bg-ink text-white" : "bg-panel-2 text-ink-2 hover:text-ink"}`}>
                {s.label} <span className="tabular-nums opacity-70">{n}</span>
              </button>
            );
          })}
        </div>
      )}

      {editing && setup && (
        <BoardEditor kind="engage" stages={stages}
          counts={Object.fromEntries(stages.map((s) => [s.key, columns[s.key]?.length ?? 0]))}
          onClose={() => setEditing(false)}
          onSave={async (next) => { const r = await saveBoardAction("engage", next); if (!r.error) await loadSetup(); return r; }} />
      )}

      <div className="scroll-thin flex flex-1 snap-x gap-3 overflow-x-auto p-4 md:px-6">
        {shown.map((stage) => {
          const list = columns[stage.key] ?? [];
          const tone = TONE_STYLES[stage.tone];
          const avg = list.length ? Math.round(list.reduce((s, it) => s + it.score, 0) / list.length) : null;
          return (
            <section key={stage.key}
              onDragOver={(e) => { e.preventDefault(); setOver(stage.key); }}
              onDragLeave={() => setOver((o) => (o === stage.key ? null : o))}
              onDrop={(e) => { e.preventDefault(); setOver(null); drop(e.dataTransfer.getData("text/plain"), stage.key); }}
              className={`flex w-[280px] shrink-0 snap-start flex-col rounded-2xl border transition md:w-auto md:min-w-[230px] md:flex-1 ${over === stage.key && dragging ? "border-brand bg-brand-soft/40" : "border-transparent bg-panel-2/60"}`}>
              <header className="flex items-center gap-2 px-3 pb-2 pt-3">
                <span className={`h-2 w-2 rounded-full ${tone.dot}`} />
                <h2 className="truncate text-sm font-semibold">{stage.label}</h2>
                <span className="rounded-full bg-panel px-1.5 text-[11px] font-semibold tabular-nums text-ink-2">{list.length}</span>
                {avg != null && <span className="ml-auto text-[11px] tabular-nums text-ink-3">avg {avg}</span>}
              </header>
              <ul className="scroll-thin flex-1 space-y-2 overflow-y-auto px-2 pb-2">
                {!convs && !setup && [0, 1].map((i) => <li key={i} className="skeleton h-28" />)}
                {list.map((it) => {
                  const id = it.kind === "chat" ? it.c.id : `crm:${it.l.id}`;
                  return (
                    <li key={id} draggable
                      onDragStart={(e) => { e.dataTransfer.setData("text/plain", id); e.dataTransfer.effectAllowed = "move"; setDragging(id); }}
                      onDragEnd={() => { setDragging(null); setOver(null); }}
                      onClick={() => router.push(it.kind === "chat" ? `/whatsapp?c=${encodeURIComponent(it.c.id)}` : `/leads/${it.l.id}`)}
                      className={`card group cursor-pointer p-3 transition hover:-translate-y-px hover:border-ink-3/40 ${dragging === id ? "opacity-40" : ""}`}>
                      {it.kind === "chat" ? <ChatCard c={it.c} lost={stage.base === "lost"} /> : <LeadCard l={it.l} />}
                    </li>
                  );
                })}
                {(convs || setup) && !list.length && <li className="rounded-xl border border-dashed border-line px-3 py-8 text-center text-xs text-ink-3">No leads</li>}
              </ul>
            </section>
          );
        })}
      </div>
      {unscored > 0 && <p className="px-6 pb-3 text-xs text-ink-3">{unscored} {unscored === 1 ? "chat is" : "chats are"} being scored and will appear here shortly.</p>}
    </div>
  );
}

function ChatCard({ c, lost }: { c: Conv; lost: boolean }) {
  const l = c.lead!;
  return (
    <>
      <div className="flex items-center gap-2.5">
        <Avatar name={displayName(c)} size={30} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{displayName(c)}</div>
          <div className="truncate text-[11.5px] text-ink-3">{l.company || l.intent || c.phone}</div>
        </div>
        <ScoreRing score={l.score} size={28} />
      </div>
      {l.summary && <p className="mt-2 line-clamp-2 text-[12.5px] leading-snug text-ink-2">{l.summary}</p>}
      {l.nextStep && !lost && (
        <p className="mt-2 flex items-start gap-1.5 text-[12px] font-medium"><ArrowRight size={13} className="mt-px shrink-0 text-brand" /><span className="line-clamp-2">{l.nextStep}</span></p>
      )}
      <div className="mt-2 flex items-center gap-2 text-[11px] text-ink-3">
        <span className="rounded bg-panel-2 px-1.5 py-0.5 font-medium text-ink-2">{c.channel === "instagram" ? "Instagram" : "WhatsApp"}</span>
        {l.budget && <span className="rounded bg-panel-2 px-1.5 py-0.5 font-medium text-ink-2">{l.budget}</span>}
        {c.needsHuman && <Hand size={12} className="text-warn" aria-label="Needs a human" />}
        {c.aiEnabled && <Bot size={12} className="text-ai" aria-label="Agent on" />}
        {c.unread > 0 && <span className="h-1.5 w-1.5 rounded-full bg-brand" title={`${c.unread} unread`} />}
        <span className="ml-auto tabular-nums">{timeAgo(c.lastMessageAt)}</span>
      </div>
    </>
  );
}

function LeadCard({ l }: { l: CrmCard }) {
  return (
    <>
      <div className="flex items-center gap-2.5">
        <Avatar name={l.name} size={30} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{l.name}</div>
          <div className="truncate text-[11.5px] text-ink-3">{l.wants || l.phone || "No details yet"}</div>
        </div>
        <ScoreRing score={l.score} size={28} />
      </div>
      <div className="mt-2 flex items-center gap-2 text-[11px] text-ink-3">
        <span className="rounded bg-panel-2 px-1.5 py-0.5 font-medium text-ink-2">{l.sourceLabel}</span>
        {l.budget && <span className="truncate rounded bg-panel-2 px-1.5 py-0.5 font-medium text-ink-2">{l.budget}</span>}
        {l.agent && <span className="truncate" title={`Agent: ${l.agent}`}>{l.agent.split(" ")[0]}</span>}
        <span className="ml-auto shrink-0 tabular-nums">{timeAgo(l.at)}</span>
      </div>
    </>
  );
}
