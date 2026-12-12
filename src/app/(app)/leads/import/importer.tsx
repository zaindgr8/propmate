"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PURPOSE_LABELS, SOURCE_GROUPS, SOURCE_LABELS, STATUS_LABELS } from "@/lib/labels";
import { buildRows, FIELD_KEYS, FIELDS, guessMapping, TEMPLATE_CSV, type Defaults, type Field, type ImportLead, type ImportRow } from "@/lib/lead-import";
import type { LeadSource, Purpose } from "@/server/db/schema";
import { aiMapColumnsAction, aiTidyRowsAction, existingContactsAction, fetchGoogleSheetAction, finishImportAction, importLeadsAction, type AiPatch, type ImportResult } from "./actions";
import { parseText, readFile, type Table } from "./parse-file";

type Stage = "pick" | "review" | "importing" | "done";
type Filter = "all" | "ready" | "existing" | "fixed" | "skipped";
type Row = ImportRow & { ai: boolean; existing: boolean };

const BATCH = 100;
const AI_BATCH = 40;
const AI_MAX = 600;

export function Importer({
  aiReady,
  manager,
  agents,
  currency,
  meId,
}: {
  aiReady: boolean;
  manager: boolean;
  agents: { id: string; name: string }[];
  currency: string;
  meId: string;
}) {
  const [stage, setStage] = useState<Stage>("pick");
  const [table, setTable] = useState<Table | null>(null);
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<Field[]>([]);
  const [defaults, setDefaults] = useState<Defaults>({ source: "other", purpose: "buy" });
  const [patches, setPatches] = useState<Map<number, AiPatch>>(new Map());
  const [existing, setExisting] = useState<{ phones: Set<string>; emails: Set<string> }>({ phones: new Set(), emails: new Set() });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiProgress, setAiProgress] = useState<{ done: number; total: number } | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [assign, setAssign] = useState(manager ? "auto" : "me");
  const [useAgentColumn, setUseAgentColumn] = useState(true);
  const [createTask, setCreateTask] = useState(false);
  const [skipExisting, setSkipExisting] = useState(true);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<(ImportResult & { skipped: Row[] }) | null>(null);
  const [paste, setPaste] = useState("");
  const [sheetUrl, setSheetUrl] = useState("");
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  /* ---------- step 1: read ---------- */

  async function load(t: Table, name: string) {
    setTable(t);
    setFileName(name);
    setPatches(new Map());
    setError(null);
    setFilter("all");
    const guess = guessMapping(t.headers, t.rows.slice(0, 20));
    setMapping(guess);
    setStage("review");
    // Let the AI place the columns the rules couldn't (anything left as notes/ignore).
    const unsure = guess.filter((f) => f === "notes" || f === "ignore").length;
    if (aiReady && unsure > 0) {
      setAiNote("AI is checking the columns…");
      const res = await aiMapColumnsAction(t.headers, t.rows.slice(0, 5));
      if (res.mapping) {
        let changed = 0;
        const merged = guess.map((f, i) => {
          const a = res.mapping![i];
          if ((f === "notes" || f === "ignore") && a && a !== f && !(a !== "phone" && a !== "notes" && a !== "ignore" && guess.includes(a))) {
            changed++;
            return a;
          }
          return f;
        });
        setMapping(merged);
        setAiNote(changed ? `AI matched ${changed} more ${changed === 1 ? "column" : "columns"}. Check them below.` : null);
      } else setAiNote(res.error ? `AI column check skipped: ${res.error}` : null);
    }
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    setBusy("Reading the file…");
    try {
      await load(await readFile(f), f.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that file.");
    } finally {
      setBusy(null);
    }
  }

  async function onPaste() {
    try {
      await load(parseText(paste), "Pasted rows");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read the pasted rows.");
    }
  }

  async function onSheet() {
    setBusy("Opening the Google Sheet…");
    setError(null);
    try {
      const res = await fetchGoogleSheetAction(sheetUrl);
      if (!res.text) setError(res.error ?? "Couldn't open that sheet.");
      else await load(parseText(res.text), "Google Sheet");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that sheet.");
    } finally {
      setBusy(null);
    }
  }

  /* ---------- step 2: review ---------- */

  const rows: Row[] = useMemo(() => {
    if (!table) return [];
    const built = buildRows(table.headers, table.rows, mapping, defaults);
    return built.map((r) => {
      const p = patches.get(r.line);
      const lead = p ? applyPatch(r.lead, p, defaults, r.warnings) : r.lead;
      const isExisting = !r.skip && ((!!lead.phone && existing.phones.has(lead.phone)) || (!!lead.email && existing.emails.has(lead.email)));
      return { ...r, lead, ai: !!p, existing: isExisting, needsAi: r.needsAi && !p };
    });
  }, [table, mapping, defaults, patches, existing]);

  // Look up which contacts are already in the CRM (debounced while the mapping changes).
  const contactKey = useMemo(() => {
    const phones = rows.filter((r) => !r.skip && r.lead.phone).map((r) => r.lead.phone!);
    const emails = rows.filter((r) => !r.skip && r.lead.email).map((r) => r.lead.email!);
    return JSON.stringify([phones, emails]);
  }, [rows]);
  useEffect(() => {
    if (stage !== "review") return;
    const [phones, emails] = JSON.parse(contactKey) as [string[], string[]];
    if (!phones.length && !emails.length) return;
    const t = setTimeout(() => {
      existingContactsAction(phones, emails)
        .then((r) => setExisting({ phones: new Set(r.phones), emails: new Set(r.emails) }))
        .catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [contactKey, stage]);

  const counts = useMemo(() => {
    const c = { all: rows.length, ready: 0, existing: 0, fixed: 0, skipped: 0, needsAi: 0 };
    for (const r of rows) {
      if (r.skip) c.skipped++;
      else if (r.existing) c.existing++;
      else c.ready++;
      if (!r.skip && (r.warnings.length || r.ai)) c.fixed++;
      if (r.needsAi) c.needsAi++;
    }
    return c;
  }, [rows]);

  const shown = rows.filter((r) =>
    filter === "all" ? true : filter === "ready" ? !r.skip && !r.existing : filter === "existing" ? r.existing : filter === "fixed" ? !r.skip && (r.warnings.length > 0 || r.ai) : !!r.skip,
  );

  async function tidyWithAi() {
    if (!table) return;
    const todo = rows.filter((r) => r.needsAi).slice(0, AI_MAX);
    if (!todo.length) return;
    setAiProgress({ done: 0, total: todo.length });
    setAiNote(null);
    let failed: string | null = null;
    const next = new Map(patches);
    for (let i = 0; i < todo.length; i += AI_BATCH) {
      const batch = todo.slice(i, i + AI_BATCH).map((r) => {
        const cells: Record<string, string> = {};
        const raw = table.rows[r.line - 2] ?? [];
        mapping.forEach((f, c) => {
          const v = raw[c]?.trim();
          if (v && f !== "ignore" && f !== "phone" && f !== "email") cells[table.headers[c] || `Column ${c + 1}`] = v;
        });
        return { line: r.line, cells };
      });
      const res = await aiTidyRowsAction(batch).catch(() => ({ error: "The AI request failed.", rows: undefined }));
      if (res.rows) for (const p of res.rows) next.set(p.line, p);
      else {
        failed = res.error ?? "The AI request failed.";
        break;
      }
      setPatches(new Map(next));
      setAiProgress({ done: Math.min(todo.length, i + AI_BATCH), total: todo.length });
    }
    setAiProgress(null);
    setAiNote(failed ? `AI stopped: ${failed}` : `AI tidied ${todo.length} ${todo.length === 1 ? "row" : "rows"}. Rows marked AI were filled in from the notes.`);
  }

  /* ---------- step 3: import ---------- */

  async function runImport() {
    const toSend = rows.filter((r) => !r.skip && !(skipExisting && r.existing));
    if (!toSend.length) return;
    setStage("importing");
    setProgress(0);
    const importId = crypto.randomUUID();
    const total: ImportResult = { created: 0, existing: 0, failed: [], byAgent: {} };
    for (let i = 0; i < toSend.length; i += BATCH) {
      const batch = toSend.slice(i, i + BATCH).map((r) => ({ line: r.line, ...r.lead }));
      try {
        const res = await importLeadsAction(batch, { importId, fileName, assign, useAgentColumn, createTask, skipExisting });
        total.created += res.created;
        total.existing += res.existing;
        total.failed.push(...res.failed);
        for (const [k, n] of Object.entries(res.byAgent)) total.byAgent[k] = (total.byAgent[k] ?? 0) + n;
      } catch {
        total.failed.push(...batch.map((b) => ({ line: b.line, error: "Couldn't save this batch. Try importing these rows again." })));
      }
      setProgress(Math.min(toSend.length, i + BATCH) / toSend.length);
    }
    await finishImportAction(importId, fileName, total.byAgent).catch(() => {});
    const skipped = rows.filter((r) => r.skip || (skipExisting && r.existing));
    setResult({ ...total, existing: total.existing + (skipExisting ? rows.filter((r) => !r.skip && r.existing).length : 0), skipped });
    setStage("done");
  }

  function downloadProblems() {
    if (!table || !result) return;
    const failedLines = new Map(result.failed.map((f) => [f.line, f.error]));
    const lines = [
      ["Row", "Reason", ...table.headers],
      ...rows
        .filter((r) => r.skip || failedLines.has(r.line))
        .map((r) => [String(r.line), r.skip ?? failedLines.get(r.line) ?? "", ...(table.rows[r.line - 2] ?? [])]),
    ];
    downloadCsv(lines.map((l) => l.map(csvCell).join(",")).join("\n"), "leads-not-imported.csv");
  }

  function reset() {
    setStage("pick");
    setTable(null);
    setResult(null);
    setPaste("");
    setSheetUrl("");
    setAiNote(null);
    setExisting({ phones: new Set(), emails: new Set() });
  }

  /* ---------- render ---------- */

  if (stage === "pick") {
    return (
      <div className="grid max-w-5xl gap-5 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              onFile(e.dataTransfer.files[0]);
            }}
            onClick={() => fileInput.current?.click()}
            className={`card flex cursor-pointer flex-col items-center justify-center border-2 border-dashed px-6 py-14 text-center transition ${dragging ? "border-brand bg-brand/5" : "border-line hover:border-brand"}`}
          >
            <div className="text-3xl">⇪</div>
            <p className="mt-3 font-semibold">Drop a CSV or Excel file here</p>
            <p className="mt-1 text-sm text-slate-500">or click to choose one · .csv, .xlsx, .tsv · up to 5,000 rows</p>
            <input ref={fileInput} type="file" accept=".csv,.tsv,.txt,.xlsx,.xlsm,.xls,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          </div>

          <div className="card space-y-3 p-5">
            <h2 className="font-semibold">Google Sheet</h2>
            <div className="flex gap-2">
              <input className="input" value={sheetUrl} onChange={(e) => setSheetUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" />
              <button type="button" className="btn-secondary shrink-0" disabled={!sheetUrl.trim() || !!busy} onClick={onSheet}>Open</button>
            </div>
            <p className="text-xs text-slate-500">The sheet must be shared as &quot;Anyone with the link can view&quot;. The tab in the link is the one imported.</p>
          </div>

          <div className="card space-y-3 p-5">
            <h2 className="font-semibold">Or paste rows</h2>
            <textarea className="input min-h-32 py-2 font-mono text-xs" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"Copy the cells in Excel or Google Sheets (with the heading row) and paste here"} />
            <button type="button" className="btn-secondary" disabled={!paste.trim()} onClick={onPaste}>Read pasted rows</button>
          </div>
          {busy && <p className="text-sm text-slate-500">{busy}</p>}
          {error && <p className="rounded-lg bg-coral-soft px-4 py-3 text-sm text-coral-dark">{error}</p>}
        </div>

        <aside className="card h-fit space-y-4 p-5 text-sm text-slate-600">
          <h2 className="font-semibold text-ink">Any layout works</h2>
          <p>Exports from Property Finder, Bayut, Leadrat, Salesforce, Zoho or your own sheet. Headings like &quot;Mobile No&quot;, &quot;Client&quot;, &quot;Requirement&quot; or &quot;Assigned To&quot; are recognised.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Phone numbers are put in international format (050… becomes +97150…).</li>
            <li>Budgets like &quot;1.2-1.5M&quot; or &quot;AED 800k&quot;, and &quot;2BR&quot; or &quot;Studio&quot;, become numbers.</li>
            <li>Rows with the same phone or email are merged, and contacts already in your CRM are flagged.</li>
            <li>Columns that don&apos;t fit a field are kept in the lead&apos;s notes, so nothing is lost.</li>
            <li>{aiReady ? "Your AI assistant can read free-text notes and fill in area, budget, bedrooms and type." : "Connect an AI key in Settings → AI assistant and AI will also fill in details from free-text notes."}</li>
          </ul>
          <button type="button" className="text-brand hover:underline" onClick={() => downloadCsv(TEMPLATE_CSV, "orqad-crm-leads-template.csv")}>Download a template</button>
        </aside>
      </div>
    );
  }

  if (stage === "importing") {
    return (
      <div className="card max-w-xl space-y-3 p-6">
        <p className="font-semibold">Importing leads…</p>
        <div className="h-2 overflow-hidden rounded-full bg-canvas">
          <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
        <p className="text-sm text-slate-500">{Math.round(progress * 100)}% · keep this page open until it finishes.</p>
      </div>
    );
  }

  if (stage === "done" && result) {
    const notImported = result.skipped.filter((r) => r.skip).length + result.failed.length;
    return (
      <div className="card max-w-2xl space-y-5 p-6">
        <div>
          <h2 className="text-xl font-bold">{result.created.toLocaleString()} {result.created === 1 ? "lead" : "leads"} imported</h2>
          <p className="mt-1 text-sm text-slate-500">From {fileName}.</p>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center">
          <Stat n={result.created} label="New leads" tone="text-brand" />
          <Stat n={result.existing} label={skipExisting ? "Already in your CRM (left as is)" : "Already in your CRM (enquiry added)"} />
          <Stat n={notImported} label="Not imported" tone={notImported ? "text-coral-dark" : undefined} />
        </div>
        {manager && Object.keys(result.byAgent).length > 0 && (
          <div className="text-sm">
            <p className="label">Assigned to</p>
            <ul className="space-y-1">
              {Object.entries(result.byAgent).map(([id, n]) => (
                <li key={id} className="flex justify-between border-b border-line py-1">
                  <span>{id === "none" ? "Unassigned" : (agents.find((a) => a.id === id)?.name ?? "Agent")}</span>
                  <span className="tabular-nums text-slate-600">{n}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Link href="/leads" className="btn-primary">View leads</Link>
          {notImported > 0 && <button type="button" className="btn-secondary" onClick={downloadProblems}>Download rows not imported</button>}
          <button type="button" className="btn-secondary" onClick={reset}>Import another file</button>
        </div>
      </div>
    );
  }

  if (!table) return null;
  const sendCount = rows.filter((r) => !r.skip && !(skipExisting && r.existing)).length;
  const hasAgentCol = mapping.includes("agent");

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
        <div>
          <span className="font-semibold">{fileName}</span>
          {table.sheet && <span className="text-slate-500"> · sheet &quot;{table.sheet}&quot;</span>}
          <span className="text-slate-500"> · {rows.length.toLocaleString()} rows, {table.headers.length} columns</span>
        </div>
        <button type="button" className="text-brand hover:underline" onClick={reset}>Choose another file</button>
        {aiNote && <span className="text-slate-600">✦ {aiNote}</span>}
      </div>

      <div className="grid gap-5 xl:grid-cols-[400px_minmax(0,1fr)]">
        <div className="space-y-5">
          <section className="card p-4">
            <h2 className="mb-1 font-semibold">Columns</h2>
            <p className="mb-3 text-xs text-slate-500">Check what each column is. &quot;Add to notes&quot; keeps it on the lead as text.</p>
            <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
              {table.headers.map((h, i) => (
                <div key={i} className="grid grid-cols-[1fr_170px] items-center gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{h || `Column ${i + 1}`}</p>
                    <p className="truncate text-xs text-slate-400">{table.rows.slice(0, 3).map((r) => r[i]).filter(Boolean).join(" · ") || "empty"}</p>
                  </div>
                  <select
                    className={`input h-9 text-sm ${mapping[i] === "ignore" ? "text-slate-400" : ""}`}
                    value={mapping[i]}
                    onChange={(e) => setMapping((m) => m.map((f, j) => (j === i ? (e.target.value as Field) : f)))}
                  >
                    {FIELD_KEYS.map((f) => <option key={f} value={f}>{FIELDS[f]}</option>)}
                  </select>
                </div>
              ))}
            </div>
            {!mapping.includes("phone") && !mapping.includes("email") && (
              <p className="mt-3 rounded-lg bg-coral-soft px-3 py-2 text-xs text-coral-dark">Pick the column with phone numbers or emails. Leads need one of them.</p>
            )}
          </section>

          <section className="card space-y-4 p-4">
            <h2 className="font-semibold">Settings</h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="label">Source if not in the file</span>
                <select className="input" value={defaults.source} onChange={(e) => setDefaults({ ...defaults, source: e.target.value as LeadSource })}>
                  {SOURCE_GROUPS.map((g) => (
                    <optgroup key={g.label} label={g.label}>
                      {g.sources.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="label">Looking to, if not in the file</span>
                <select className="input" value={defaults.purpose} onChange={(e) => setDefaults({ ...defaults, purpose: e.target.value as Purpose })}>
                  {(Object.keys(PURPOSE_LABELS) as Purpose[]).map((p) => <option key={p} value={p}>{PURPOSE_LABELS[p]}</option>)}
                </select>
              </label>
            </div>
            {manager ? (
              <label className="block">
                <span className="label">Assign new leads to</span>
                <select className="input" value={assign} onChange={(e) => setAssign(e.target.value)}>
                  <option value="auto">Share across the team (round-robin)</option>
                  <option value="me">Me</option>
                  <option value="none">Nobody for now</option>
                  <optgroup label="One agent">
                    {agents.filter((a) => a.id !== meId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </optgroup>
                </select>
              </label>
            ) : (
              <p className="text-sm text-slate-600">New leads will be assigned to you.</p>
            )}
            {manager && hasAgentCol && (
              <Check checked={useAgentColumn} onChange={setUseAgentColumn}>
                Use the Agent column when it matches a team member&apos;s name or email
              </Check>
            )}
            <Check checked={createTask} onChange={setCreateTask}>Add a &quot;call&quot; task for each new lead, due tomorrow</Check>
            <div className="space-y-1.5 text-sm">
              <p className="label">If a contact is already in your CRM</p>
              <Radio checked={skipExisting} onChange={() => setSkipExisting(true)}>Leave the existing lead as it is</Radio>
              <Radio checked={!skipExisting} onChange={() => setSkipExisting(false)}>Log it on the existing lead as a repeat enquiry</Radio>
            </div>
          </section>
        </div>

        <section className="card min-w-0 p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {(
              [
                ["all", "All", counts.all],
                ["ready", "New", counts.ready],
                ["existing", "Already in your CRM", counts.existing],
                ["fixed", "Cleaned up", counts.fixed],
                ["skipped", "Won't import", counts.skipped],
              ] as [Filter, string, number][]
            ).map(([k, label, n]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${filter === k ? "bg-ink text-white" : "bg-canvas text-slate-600 hover:bg-line"}`}
              >
                {label} · {n.toLocaleString()}
              </button>
            ))}
            {aiReady && counts.needsAi > 0 && (
              <button type="button" className="btn-secondary ml-auto h-8 px-3 text-xs" disabled={!!aiProgress} onClick={tidyWithAi}>
                {aiProgress ? `AI tidying… ${aiProgress.done}/${aiProgress.total}` : `✦ Tidy ${Math.min(counts.needsAi, AI_MAX).toLocaleString()} rows with AI`}
              </button>
            )}
          </div>
          {aiReady && counts.needsAi > 0 && !aiProgress && (
            <p className="mb-3 text-xs text-slate-500">
              {counts.needsAi.toLocaleString()} {counts.needsAi === 1 ? "row has" : "rows have"} details only in free text (or no name). AI can read them and fill in area, budget, bedrooms, type, source and status.
            </p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="pb-2 pr-2 font-medium">Row</th>
                  <th className="pb-2 pr-2 font-medium">Name</th>
                  <th className="pb-2 pr-2 font-medium">Phone / email</th>
                  <th className="pb-2 pr-2 font-medium">Wants</th>
                  <th className="pb-2 pr-2 font-medium">Budget ({currency})</th>
                  <th className="pb-2 pr-2 font-medium">Source</th>
                  <th className="pb-2 pr-2 font-medium">Status</th>
                  <th className="pb-2 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line align-top">
                {shown.slice(0, 200).map((r) => (
                  <tr key={r.line} className={r.skip ? "text-slate-400" : ""}>
                    <td className="py-2 pr-2 tabular-nums text-slate-400">{r.line}</td>
                    <td className="py-2 pr-2">
                      <p className="font-medium">{r.lead.name || "—"}</p>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {r.skip && <Badge tone="coral">{r.skip}</Badge>}
                        {r.existing && <Badge tone="sand">Already in your CRM</Badge>}
                        {r.ai && <Badge tone="brand">AI</Badge>}
                        {r.lead.agent && manager && <Badge>{r.lead.agent}</Badge>}
                      </div>
                      {r.warnings.map((w) => <p key={w} className="mt-0.5 text-xs text-amber-700">{w}</p>)}
                    </td>
                    <td className="py-2 pr-2 text-xs">
                      {r.lead.phone && <p className="tabular-nums">+{r.lead.phone}</p>}
                      {r.lead.email && <p className="text-slate-500">{r.lead.email}</p>}
                    </td>
                    <td className="py-2 pr-2 text-xs">
                      <p>{[PURPOSE_LABELS[r.lead.purpose], r.lead.propertyType, r.lead.bedrooms != null && r.lead.propertyType !== "Studio" ? (r.lead.bedrooms === 0 ? "Studio" : `${r.lead.bedrooms} bed`) : null].filter(Boolean).join(" · ")}</p>
                      {r.lead.area && <p className="text-slate-500">{r.lead.area}</p>}
                    </td>
                    <td className="py-2 pr-2 text-xs tabular-nums">{budget(r.lead)}</td>
                    <td className="py-2 pr-2 text-xs">{SOURCE_LABELS[r.lead.source]}</td>
                    <td className="py-2 pr-2 text-xs">
                      {STATUS_LABELS[r.lead.status]}
                      {r.lead.createdAt && <p className="text-slate-400">{new Date(r.lead.createdAt).toLocaleDateString()}</p>}
                    </td>
                    <td className="max-w-72 py-2 text-xs text-slate-500">
                      <p className="line-clamp-3 whitespace-pre-line">{r.lead.notes}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length > 200 && <p className="mt-3 text-xs text-slate-500">Showing the first 200 of {shown.length.toLocaleString()} rows. All of them will be imported.</p>}
            {!shown.length && <p className="py-10 text-center text-sm text-slate-500">No rows here.</p>}
          </div>
        </section>
      </div>

      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white/95 p-4 shadow-lg backdrop-blur">
        <p className="text-sm text-slate-600">
          <strong className="text-ink">{sendCount.toLocaleString()}</strong> {sendCount === 1 ? "row" : "rows"} will be imported
          {counts.skipped > 0 && <> · {counts.skipped.toLocaleString()} skipped</>}
          {skipExisting && counts.existing > 0 && <> · {counts.existing.toLocaleString()} already in your CRM left as is</>}
        </p>
        <button type="button" className="btn-primary ml-auto" disabled={!sendCount || !!aiProgress} onClick={runImport}>
          Import {sendCount.toLocaleString()} {sendCount === 1 ? "lead" : "leads"}
        </button>
      </div>
    </div>
  );
}

/** AI fills gaps; it never overrides a value the sheet already gave. */
function applyPatch(lead: ImportLead, p: AiPatch, defaults: Defaults, warnings: string[]): ImportLead {
  const out = { ...lead };
  if (p.name && (warnings.some((w) => w.startsWith("No name")) || !lead.name)) out.name = p.name.trim().slice(0, 120);
  if (p.purpose && lead.purpose === defaults.purpose) out.purpose = p.purpose;
  if (p.propertyType && !lead.propertyType) out.propertyType = p.propertyType.slice(0, 60);
  if (p.bedrooms != null && lead.bedrooms == null) out.bedrooms = p.bedrooms;
  if (p.area && !lead.area) out.area = p.area.slice(0, 120);
  if (lead.budgetMin == null && lead.budgetMax == null) {
    out.budgetMin = p.budgetMin ?? null;
    out.budgetMax = p.budgetMax ?? null;
  }
  if (p.source && lead.source === defaults.source) out.source = p.source;
  if (p.status && lead.status === "new") out.status = p.status;
  if (p.summary) out.notes = [`Summary: ${p.summary}`, lead.notes].filter(Boolean).join("\n").slice(0, 4000);
  return out;
}

function money(n: number) {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}
function budget(l: ImportLead) {
  if (l.budgetMin != null && l.budgetMax != null) return `${money(l.budgetMin)}–${money(l.budgetMax)}`;
  if (l.budgetMax != null) return `up to ${money(l.budgetMax)}`;
  if (l.budgetMin != null) return `from ${money(l.budgetMin)}`;
  return "";
}

function csvCell(v: string) {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
function downloadCsv(text: string, name: string) {
  const url = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Badge({ children, tone }: { children: React.ReactNode; tone?: "coral" | "sand" | "brand" }) {
  const cls = tone === "coral" ? "bg-coral-soft text-coral-dark" : tone === "sand" ? "bg-amber-50 text-amber-800" : tone === "brand" ? "bg-brand/10 text-brand" : "bg-canvas text-slate-600";
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{children}</span>;
}
function Stat({ n, label, tone }: { n: number; label: string; tone?: string }) {
  return (
    <div className="rounded-xl bg-canvas p-3">
      <p className={`text-2xl font-bold tabular-nums ${tone ?? ""}`}>{n.toLocaleString()}</p>
      <p className="text-xs text-slate-500">{label}</p>
    </div>
  );
}
function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand" />
      <span>{children}</span>
    </label>
  );
}
function Radio({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-2">
      <input type="radio" checked={checked} onChange={onChange} className="h-4 w-4 accent-brand" />
      <span>{children}</span>
    </label>
  );
}
