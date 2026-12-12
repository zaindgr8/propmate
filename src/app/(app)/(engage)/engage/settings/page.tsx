"use client";
import { ENGAGE_TABS, SectionTabs } from "@/components/section-tabs";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle, Check, CheckCircle2, Copy, CreditCard, KeyRound, Loader2, MessageCircle, PhoneCall, Wallet, X, Zap,
} from "lucide-react";
import { api } from "@/engage/lib/whatsapp/client";
import { fmt } from "@/engage/lib/voice/calls";
import type { Invite, WorkspaceInfo } from "@/engage/lib/tenant/types";
import InstagramCard from "@/engage/components/settings/InstagramCard";
import WhatsAppCloudCard from "@/engage/components/settings/WhatsAppCloudCard";

type Source = "workspace" | "env" | null;
type View = {
  workspace: WorkspaceInfo;
  sources: Record<"twilioAccountSid" | "twilioAuthToken" | "twilioFrom" | "twilioMessagingServiceSid" | "retellApiKey" | "retellAgentIds", Source>;
  webhooks: { inbound: string; status: string; publicBaseUrlSet: boolean };
  users: { username: string; display_name: string; email: string | null; role: string; modules: string[]; active: boolean; last_login_at: string | null }[];
  invites: Invite[];
  canManage: boolean;
  /** The Orqad AI team: sees the supplier accounts behind WhatsApp and calls. */
  platformAdmin?: boolean;
};

// Each part has its own entry in the sidebar's Admin section (?tab=…); Team lives at /whatsapp/team.
const TABS = {
  connections: { title: "Connections", sub: "The WhatsApp number, Instagram account and AI calls this workspace uses." },
  billing: { title: "Billing", sub: "Your Engage wallet: WhatsApp messages and AI calls are paid from it." },
  general: { title: "General", sub: "Your workspace's name and details." },
} as const;
type Tab = keyof typeof TABS;

export default function WorkspaceSettings() {
  const [v, setV] = useState<View | null>(null);
  const [error, setError] = useState("");
  const q = useSearchParams().get("tab");
  const tab: Tab = q === "billing" || q === "general" ? q : "connections";
  const load = useCallback(() => api<View>("/api/workspace").then(setV).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  // Back from "Connect Instagram": show how it went, then tidy the address bar.
  const [igNotice, setIgNotice] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const ok = q.get("ig"), bad = q.get("ig_error");
    if (!ok && !bad) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the redirect back
    setIgNotice(ok ? { ok: true, text: `Instagram connected: @${ok}. New DMs will appear in the inbox.` } : { ok: false, text: bad! });
    window.history.replaceState(null, "", q.get("tab") === "billing" ? "/engage/settings?tab=billing" : "/engage/settings");
  }, []);

  if (!v) return <div className="grid h-full place-items-center text-ink-3">{error ? <p className="text-sm text-danger">{error}</p> : <Loader2 className="animate-spin" />}</div>;
  const w = v.workspace;

  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-4 py-6 md:px-8">
        <div className="mb-5">
          <h1 className="text-2xl font-semibold tracking-tight">{TABS[tab].title}</h1>
          <p className="text-sm text-ink-2">{w.name} · {TABS[tab].sub}</p>
          <div className="mt-3"><SectionTabs tabs={ENGAGE_TABS[tab === "connections" ? "integrations" : tab === "billing" ? "billing" : "settings"]} on={1} label={TABS[tab].title} /></div>
        </div>

        {igNotice && (
          <div className={`mb-4 flex items-start gap-2 rounded-xl px-4 py-3 text-sm ${igNotice.ok ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>
            <span className="flex-1">{igNotice.text}</span><button onClick={() => setIgNotice(null)}><X size={16} /></button>
          </div>
        )}
        {error && <div className="mb-4 flex items-start gap-2 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger"><span className="flex-1">{error}</span><button onClick={() => setError("")}><X size={16} /></button></div>}
        {!v.canManage && <p className="mb-4 rounded-xl bg-info-soft px-4 py-3 text-sm text-info">Only the workspace owner and admins can change these settings.</p>}

        {tab === "connections" && <Connections v={v} onSaved={setV} />}
        {tab === "billing" && <Billing v={v} />}
        {tab === "general" && <General v={v} onSaved={setV} />}
      </div>
    </div>
  );
}

function SourceTag({ s }: { s: Source }) {
  if (s === "workspace") return <span className="rounded-md bg-ok-soft px-1.5 py-0.5 text-[10px] font-semibold text-ok">SAVED</span>;
  if (s === "env") return <span className="rounded-md bg-info-soft px-1.5 py-0.5 text-[10px] font-semibold text-info" title="Coming from .env.local on the server">FROM .ENV</span>;
  return null;
}

function Field({ label, hint, source, children }: { label: string; hint?: string; source?: Source; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center gap-2 text-xs font-medium text-ink-2">{label}{source !== undefined && <SourceTag s={source} />}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-ink-3">{hint}</span>}
    </label>
  );
}

function Copyable({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <span className="mb-1 block text-[11px] font-medium text-ink-3">{label}</span>
      <div className="flex items-center gap-2 rounded-xl border border-line bg-panel-2 p-1.5 pl-3">
        <span className="min-w-0 flex-1 truncate font-mono text-xs">{value}</span>
        <button type="button" className="btn h-7 px-2.5 text-xs" onClick={() => { void navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
          {copied ? <Check size={13} /> : <Copy size={13} />}
        </button>
      </div>
    </div>
  );
}

function useTest() {
  const [state, setState] = useState<{ busy: boolean; ok?: boolean; msg?: string }>({ busy: false });
  const run = async (json: Record<string, unknown>) => {
    setState({ busy: true });
    try {
      const r = await api<{ detail: string }>("/api/workspace/test", { method: "POST", json });
      setState({ busy: false, ok: true, msg: r.detail });
    } catch (e) { setState({ busy: false, ok: false, msg: (e as Error).message }); }
  };
  return [state, run] as const;
}

function Connections({ v, onSaved }: { v: View; onSaved: (v: View) => void }) {
  const w = v.workspace;
  const wa = w.modules.includes("whatsapp");
  const calls = w.modules.includes("calls");
  const [tw, setTw] = useState({
    twilioAccountSid: w.config.twilioAccountSid ?? "", twilioAuthToken: "",
    twilioFrom: (w.config.twilioFrom ?? "").replace(/^whatsapp:/, ""), twilioMessagingServiceSid: w.config.twilioMessagingServiceSid ?? "",
  });
  const [rt, setRt] = useState({ retellApiKey: "", retellAgentIds: (w.config.retellAgentIds ?? []).join(", ") });
  const [saving, setSaving] = useState<"" | "twilio" | "retell">("");
  const [saved, setSaved] = useState<"" | "twilio" | "retell">("");
  const [err, setErr] = useState("");
  const [twTest, testTw] = useTest();
  const [rtTest, testRt] = useTest();
  const ro = !v.canManage;

  const save = async (kind: "twilio" | "retell", json: Record<string, unknown>) => {
    setSaving(kind); setErr("");
    try {
      onSaved(await api<View>("/api/workspace", { method: "PATCH", json }));
      setSaved(kind); setTimeout(() => setSaved(""), 2000);
      if (kind === "twilio") setTw((x) => ({ ...x, twilioAuthToken: "" }));
      else setRt((x) => ({ ...x, retellApiKey: "" }));
    } catch (e) { setErr((e as Error).message); }
    setSaving("");
  };
  // Only send the secret when something was typed, so saving other fields keeps the stored one.
  const twBody = () => ({ ...tw, twilioAuthToken: tw.twilioAuthToken || undefined });
  const twConnected = Boolean((v.sources.twilioAccountSid && v.sources.twilioAuthToken) && (v.sources.twilioFrom || v.sources.twilioMessagingServiceSid));
  const rtConnected = Boolean(v.sources.retellApiKey);

  return (
    <div className="space-y-6">
      {err && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{err}</p>}

      {wa && <WhatsAppCloudCard canManage={v.canManage} />}

      {wa && v.platformAdmin && (
        <section className="card overflow-hidden">
          <header className="flex items-center gap-3 border-b border-line px-5 py-4">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#25D366]/15 text-[#128C7E]"><MessageCircle size={18} /></span>
            <div className="min-w-0 flex-1 leading-tight"><h2 className="font-semibold">WhatsApp via Twilio <span className="ml-1 text-xs font-normal text-ink-3">(alternative)</span></h2><p className="text-xs text-ink-3">Orqad AI team only: a Twilio WhatsApp sender, instead of the Meta connection above.</p></div>
            <Status ok={twConnected} />
          </header>
          <div className="grid gap-4 p-5 md:grid-cols-2">
            <Field label="Account SID" source={v.sources.twilioAccountSid} hint="Twilio Console → Account info. Starts with AC.">
              <input className="input font-mono text-xs" disabled={ro} value={tw.twilioAccountSid} onChange={(e) => setTw({ ...tw, twilioAccountSid: e.target.value.trim() })} placeholder="AC…" autoComplete="off" />
            </Field>
            <Field label="Auth token" source={v.sources.twilioAuthToken} hint={v.sources.twilioAuthToken ? "Saved and hidden. Type a new one to replace it." : "Twilio Console → Account info."}>
              <input className="input font-mono text-xs" type="password" disabled={ro} value={tw.twilioAuthToken} onChange={(e) => setTw({ ...tw, twilioAuthToken: e.target.value.trim() })}
                placeholder={v.sources.twilioAuthToken ? "•••••••••••••••• (saved)" : "32 characters"} autoComplete="new-password" />
            </Field>
            <Field label="WhatsApp sender number" source={v.sources.twilioFrom} hint="Your approved WhatsApp number, e.g. +971501234567.">
              <input className="input font-mono text-xs" disabled={ro} value={tw.twilioFrom} onChange={(e) => setTw({ ...tw, twilioFrom: e.target.value })} placeholder="+14155238886" />
            </Field>
            <Field label="Messaging Service SID (optional)" source={v.sources.twilioMessagingServiceSid} hint="Use instead of a single number. Starts with MG.">
              <input className="input font-mono text-xs" disabled={ro} value={tw.twilioMessagingServiceSid} onChange={(e) => setTw({ ...tw, twilioMessagingServiceSid: e.target.value.trim() })} placeholder="MG…" />
            </Field>
          </div>
          <div className="space-y-3 border-t border-line bg-panel-2/40 px-5 py-4">
            <p className="text-xs font-medium text-ink-2">In Twilio, set your WhatsApp sender&apos;s webhooks to:</p>
            <div className="grid gap-3 md:grid-cols-2">
              <Copyable label="When a message comes in (POST)" value={v.webhooks.inbound} />
              <Copyable label="Status callback URL" value={v.webhooks.status} />
            </div>
            {!v.webhooks.publicBaseUrlSet && <p className="text-[11px] text-warn">These use the address you&apos;re on now. Once the app is deployed, set PUBLIC_BASE_URL so they point at the public address.</p>}
          </div>
          {!ro && (
            <footer className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
              <TestResult t={twTest} />
              <button className="btn ml-auto" disabled={twTest.busy} onClick={() => testTw({ kind: "twilio", ...tw })}>{twTest.busy ? <Loader2 size={15} className="animate-spin" /> : <Zap size={15} />}Test connection</button>
              <button className="btn btn-primary" disabled={saving === "twilio"} onClick={() => save("twilio", twBody())}>
                {saving === "twilio" ? <Loader2 size={15} className="animate-spin" /> : saved === "twilio" ? <Check size={15} /> : <KeyRound size={15} />}{saved === "twilio" ? "Saved" : "Save"}
              </button>
            </footer>
          )}
        </section>
      )}

      {wa && <InstagramCard canManage={v.canManage} />}

      {calls && !v.platformAdmin && (
        <section className="card flex items-center gap-3 px-5 py-4">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand/10 text-brand"><PhoneCall size={18} /></span>
          <div className="min-w-0 flex-1 leading-tight"><h2 className="font-semibold">AI voice calls</h2><p className="text-xs text-ink-3">Set up and looked after by the Orqad AI team. Nothing for you to connect.</p></div>
          <Status ok={rtConnected} />
        </section>
      )}

      {calls && v.platformAdmin && (
        <section className="card overflow-hidden">
          <header className="flex items-center gap-3 border-b border-line px-5 py-4">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand/10 text-brand"><PhoneCall size={18} /></span>
            <div className="min-w-0 flex-1 leading-tight"><h2 className="font-semibold">Voice calls (Retell)</h2><p className="text-xs text-ink-3">Orqad AI team only: the Retell account whose agents and numbers this workspace calls with.</p></div>
            <Status ok={rtConnected} />
          </header>
          <div className="grid gap-4 p-5 md:grid-cols-2">
            <Field label="Retell API key" source={v.sources.retellApiKey} hint={v.sources.retellApiKey ? "Saved and hidden. Type a new one to replace it." : "Retell dashboard → Settings → API keys."}>
              <input className="input font-mono text-xs" type="password" disabled={ro} value={rt.retellApiKey} onChange={(e) => setRt({ ...rt, retellApiKey: e.target.value.trim() })}
                placeholder={v.sources.retellApiKey ? "•••••••••••••••• (saved)" : "key_…"} autoComplete="new-password" />
            </Field>
            <Field label="Allowed agents (optional)" source={v.sources.retellAgentIds} hint="Leave empty to allow every agent on the account. Separate IDs with commas.">
              <input className="input font-mono text-xs" disabled={ro} value={rt.retellAgentIds} onChange={(e) => setRt({ ...rt, retellAgentIds: e.target.value })} placeholder="agent_…, agent_…" />
            </Field>
          </div>
          {!ro && (
            <footer className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
              <TestResult t={rtTest} />
              <button className="btn ml-auto" disabled={rtTest.busy} onClick={() => testRt({ kind: "retell", retellApiKey: rt.retellApiKey })}>{rtTest.busy ? <Loader2 size={15} className="animate-spin" /> : <Zap size={15} />}Test connection</button>
              <button className="btn btn-primary" disabled={saving === "retell"} onClick={() => save("retell", { retellAgentIds: rt.retellAgentIds, ...(rt.retellApiKey ? { retellApiKey: rt.retellApiKey } : {}) })}>
                {saving === "retell" ? <Loader2 size={15} className="animate-spin" /> : saved === "retell" ? <Check size={15} /> : <KeyRound size={15} />}{saved === "retell" ? "Saved" : "Save"}
              </button>
            </footer>
          )}
        </section>
      )}

      <p className="flex items-center gap-2 px-1 text-xs text-ink-3"><KeyRound size={13} />Keys are encrypted before they&apos;re stored and never shown again after saving.</p>
    </div>
  );
}

function Status({ ok }: { ok: boolean }) {
  return ok
    ? <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-ok-soft px-2.5 text-xs font-medium text-ok"><CheckCircle2 size={13} />Connected</span>
    : <span className="inline-flex h-6 items-center rounded-full bg-warn-soft px-2.5 text-xs font-medium text-warn">Not connected</span>;
}

function TestResult({ t }: { t: { ok?: boolean; msg?: string } }) {
  if (!t.msg) return null;
  return <span className={`text-xs ${t.ok ? "text-ok" : "text-danger"}`}>{t.ok ? "✓ " : ""}{t.msg}</span>;
}

type BillingSummary = {
  workspace: { id: string; name: string };
  currency: "USD";
  balanceCents: number;
  lowBalance: boolean;
  retell: { calls: number; costCents: number; minutes: number; error?: string; connected: boolean };
  twilio: { balanceMinor: number; currency: string; usage30dMinor: number; dailyAvgMinor: number; runwayDays: number | null; error?: string; connected: boolean };
  transactions: { id: string; kind: string; amount_cents: number; status: string; note: string | null; created_at: string }[];
  ziinaConfigured: boolean;
  canManage: boolean;
};

const TOPUP_PRESETS = [25, 50, 100, 250];
const KIND_LABEL: Record<string, string> = { topup: "Top-up", drawdown: "AI calls", refund: "Refund", adjustment: "Adjustment" };

function Billing({ v }: { v: View }) {
  const [b, setB] = useState<BillingSummary | null>(null);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState("50");
  const [paying, setPaying] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => api<BillingSummary>("/api/billing").then(setB).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  // Back from Ziina: confirm the payment (the webhook usually credits first; this covers a slow webhook).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const topup = q.get("topup");
    const pi = q.get("pi");
    if (!topup) return;
    if (topup === "success" && pi) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the redirect back
      setNotice({ ok: true, text: "Payment received — confirming it now…" });
      api<{ credited: boolean; alreadyCredited?: boolean; status?: string }>("/api/billing/confirm", { method: "POST", json: { paymentIntentId: pi } })
        .then((r) => {
          setNotice({
            ok: true,
            text: r.credited || r.alreadyCredited
              ? "Wallet topped up."
              : `Payment is ${r.status ?? "not complete"} yet — if it completes, the wallet updates automatically.`,
          });
          load();
        })
        .catch((e) => setNotice({ ok: false, text: (e as Error).message }));
    } else if (topup === "cancelled" || topup === "failed") {
      setNotice({ ok: false, text: topup === "cancelled" ? "Top-up cancelled — nothing was charged." : "The payment failed — nothing was charged. Try again." });
    }
    window.history.replaceState(null, "", "/engage/settings?tab=billing");
  }, [load]);

  const pay = async () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value < 2 || value > 5000) { setError("Top up between $2 and $5,000."); return; }
    setPaying(true); setError("");
    try {
      const r = await api<{ redirectUrl: string }>("/api/billing/topup", { method: "POST", json: { amountUsd: value } });
      window.location.href = r.redirectUrl;
    } catch (e) { setError((e as Error).message); setPaying(false); }
  };

  if (!b) return <div className="grid place-items-center py-16 text-ink-3">{error ? <p className="text-sm text-danger">{error}</p> : <Loader2 className="animate-spin" />}</div>;

  return (
    <div className="space-y-6">
      {notice && (
        <div className={`flex items-start gap-2 rounded-xl px-4 py-3 text-sm ${notice.ok ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>
          <span className="flex-1">{notice.text}</span><button onClick={() => setNotice(null)}><X size={16} /></button>
        </div>
      )}
      {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      <section className="card overflow-hidden">
        <header className="flex items-center gap-3 border-b border-line px-5 py-4">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand/10 text-brand"><Wallet size={18} /></span>
          <div className="min-w-0 flex-1 leading-tight"><h2 className="font-semibold">Wallet balance</h2><p className="text-xs text-ink-3">What you have topped up, minus what your AI calls have used. All in USD.</p></div>
          <span className={`text-2xl font-semibold tabular-nums ${b.balanceCents < 0 ? "text-danger" : ""}`}>{fmt.money(b.balanceCents)}</span>
        </header>
        {b.lowBalance && (
          <p className="flex items-start gap-2 border-b border-line bg-warn-soft px-5 py-3 text-sm text-warn">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            {b.balanceCents < 0
              ? "The wallet is overdrawn — top up to cover what your calls have already cost."
              : "Running low: the wallet won't cover about a week of your recent AI call spend. Top up before calls stop."}
          </p>
        )}
        <div className={`grid gap-4 p-5 ${v.platformAdmin ? "md:grid-cols-2" : ""}`}>
          <div>
            <h3 className="mb-1 text-xs font-medium text-ink-2">AI calls · last 30 days</h3>
            {b.retell.error ? (
              <p className="text-sm text-danger">{b.retell.error}</p>
            ) : (
              <p className="text-sm"><span className="text-lg font-semibold tabular-nums">{fmt.money(b.retell.costCents)}</span> spent · {fmt.n(b.retell.calls)} calls · {fmt.n(b.retell.minutes)} min</p>
            )}
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">What your AI agents&apos; calls cost, taken from the wallet.</p>
          </div>
          {v.platformAdmin && <div>
            <h3 className="mb-1 text-xs font-medium text-ink-2">Twilio · live balance <span className="font-normal text-ink-3">(Orqad AI team only)</span></h3>
            {!b.twilio.connected ? (
              <p className="text-sm text-ink-2">Not connected — connect Twilio in Connections to see the balance here.</p>
            ) : b.twilio.error ? (
              <p className="text-sm text-danger">{b.twilio.error}</p>
            ) : (
              <>
                <p className="text-sm"><span className="text-lg font-semibold tabular-nums">{b.twilio.currency === "USD" ? fmt.money(b.twilio.balanceMinor) : `${(b.twilio.balanceMinor / 100).toFixed(2)} ${b.twilio.currency}`}</span>
                  {b.twilio.runwayDays !== null && <span className="text-ink-3"> · about {fmt.n(b.twilio.runwayDays)} days left at your recent burn</span>}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-3">Spent {b.twilio.currency === "USD" ? fmt.money(b.twilio.usage30dMinor) : `${(b.twilio.usage30dMinor / 100).toFixed(2)} ${b.twilio.currency}`} in the last 30 days. Twilio is prepay — at $0 the account suspends outright. Top-ups here cover Twilio too; DevMate pays Twilio from the wallet.</p>
              </>
            )}
          </div>}
        </div>
      </section>

      {v.canManage ? (
        <section className="card p-5">
          <h2 className="mb-1 flex items-center gap-2 font-semibold"><CreditCard size={16} className="text-brand" />Top up</h2>
          <p className="mb-4 text-xs text-ink-3">Pay with card, Apple Pay or Google Pay. The wallet is credited as soon as the payment is confirmed.</p>
          {!b.ziinaConfigured && <p className="mb-4 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">Top-ups aren&apos;t switched on yet. Ask the Orqad AI team.</p>}
          <div className="flex flex-wrap items-center gap-2">
            {TOPUP_PRESETS.map((p) => (
              <button key={p} type="button" onClick={() => setAmount(String(p))}
                className={`h-9 rounded-lg border px-3.5 text-sm font-medium ${Number(amount) === p ? "border-brand bg-brand/5" : "border-line text-ink-2"}`}>${p}</button>
            ))}
            <label className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-3">$</span>
              <input className="input h-9 w-32 pl-7" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Top-up amount in USD" />
            </label>
            <button className="btn btn-primary ml-auto" disabled={paying || !b.ziinaConfigured} onClick={pay}>
              {paying ? <Loader2 size={15} className="animate-spin" /> : <CreditCard size={15} />}Pay ${Number(amount) > 0 ? Number(amount).toFixed(2) : "0.00"}
            </button>
          </div>
        </section>
      ) : (
        <p className="rounded-xl bg-info-soft px-4 py-3 text-sm text-info">Only the workspace owner and admins can top up.</p>
      )}

      <section className="card overflow-hidden">
        <header className="border-b border-line px-5 py-3"><h2 className="text-sm font-semibold">Transactions</h2></header>
        {b.transactions.length ? (
          <ul>
            {b.transactions.map((t) => (
              <li key={t.id} className="flex items-center gap-3 border-b border-line px-5 py-3 text-sm last:border-0">
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate font-medium">{KIND_LABEL[t.kind] ?? t.kind}{t.note ? ` — ${t.note}` : ""}</span>
                  <span className="text-xs text-ink-3">{new Date(t.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                </span>
                <span className={`font-medium tabular-nums ${t.amount_cents >= 0 ? "text-ok" : ""}`}>{t.amount_cents >= 0 ? "+" : "−"}{fmt.money(Math.abs(t.amount_cents))}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-6 text-center text-sm text-ink-3">No transactions yet — your first top-up will show up here.</p>
        )}
      </section>

      <p className="px-1 text-xs leading-relaxed text-ink-3">You pay in USD; the wallet keeps the record of every top-up and charge.</p>
    </div>
  );
}

function General({ v, onSaved }: { v: View; onSaved: (v: View) => void }) {
  const w = v.workspace;
  const [name, setName] = useState(w.name);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const save = async () => {
    setBusy(true); setMsg("");
    try { onSaved(await api<View>("/api/workspace", { method: "PATCH", json: { name } })); setMsg("Saved. Sign out and in again to see the new name everywhere."); }
    catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  return (
    <section className="card space-y-4 p-5">
      <Field label="Workspace name">
        <div className="flex gap-2">
          <input className="input" disabled={!v.canManage} value={name} onChange={(e) => setName(e.target.value)} />
          {v.canManage && <button className="btn btn-primary" disabled={busy || name.trim() === w.name || name.trim().length < 2} onClick={save}>{busy && <Loader2 size={15} className="animate-spin" />}Save</button>}
        </div>
      </Field>
      {msg && <p className="text-xs text-ink-2">{msg}</p>}
      <dl className="grid grid-cols-[140px_1fr] gap-y-2 text-sm">
        <dt className="text-ink-3">Workspace ID</dt><dd className="font-mono text-xs">{w.id}</dd>
        <dt className="text-ink-3">Plan</dt><dd className="capitalize">{w.plan}</dd>
        <dt className="text-ink-3">Modules</dt><dd>{w.modules.map((m) => (m === "whatsapp" ? "WhatsApp" : "Voice calls")).join(", ")}</dd>
        <dt className="text-ink-3">Created</dt><dd>{new Date(w.createdAt).toLocaleDateString()}</dd>
      </dl>
      <p className="text-xs text-ink-3">To change your plan or add a module, contact the Orqad AI team at management@devmatesolutions.com.</p>
    </section>
  );
}
