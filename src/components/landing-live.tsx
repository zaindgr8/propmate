"use client";

import { Icon } from "@/components/icons";
import { LogoMark } from "@/components/logo";
import { useTicker } from "@/components/landing-motion";

/** Live, looping pictures of the product for the landing page. Names and numbers are made up and labelled as samples. */

const Sample = ({ dark = false }: { dark?: boolean }) => (
  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${dark ? "bg-white/10 text-white/70" : "bg-canvas text-slate"}`}>Sample</span>
);

const Card = ({ children, className = "", label }: { children: React.ReactNode; className?: string; label: string }) => (
  <div role="img" aria-label={label} className={`rounded-3xl border border-line bg-white p-4 shadow-[0_24px_60px_-30px_rgba(27,26,46,0.35)] sm:p-5 ${className}`}>{children}</div>
);

const AGENTS = [
  { i: "OH", name: "Omar", c: "bg-peach text-coral-dark" },
  { i: "PN", name: "Priya", c: "bg-violet-soft text-violet" },
  { i: "DN", name: "Daniel", c: "bg-stage-qualified text-[#04613f]" },
  { i: "SA", name: "Sara", c: "bg-stage-new text-[#0b4f8a]" },
];

const FEED = [
  { who: "James W.", want: "1 bed · JVC · up to AED 900K", src: "Bayut", score: 72 },
  { who: "Fatima A.", want: "Villa · Arabian Ranches · AED 6M", src: "Property Finder", score: 91 },
  { who: "Ravi K.", want: "2 bed rent · Marina · AED 140K", src: "Meta Ads", score: 64 },
  { who: "Elena P.", want: "Off-plan · Dubai Hills · AED 2.2M", src: "Instagram", score: 83 },
  { who: "Ahmed H.", want: "Studio · Business Bay · AED 750K", src: "Dubizzle", score: 58 },
  { who: "Chloe M.", want: "3 bed · Downtown · AED 4.5M", src: "Your website", score: 88 },
];

/** Hero: leads arriving from every source, scored and handed out in turn. */
export function LiveLeadFeed() {
  const t = useTicker(FEED.length, 2400);
  const rows = [0, 1, 2, 3].map((k) => (t - k + FEED.length * 4) % FEED.length);
  return (
    <div className="relative">
      <div className="absolute -inset-3 -z-10 rounded-[2.5rem] bg-peach sm:-inset-5" aria-hidden />
      <Card label="New leads from portals, ads and the website arrive in one list, each scored and given to the next agent in turn">
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 font-bold">
            <span className="relative flex h-2.5 w-2.5"><span className="pulse-ring absolute inset-0 rounded-full bg-coral" /><span className="relative h-2.5 w-2.5 rounded-full bg-coral" /></span>
            New leads, live
          </p>
          <Sample />
        </div>
        <ul className="mt-4 space-y-2.5">
          {rows.map((r, k) => {
            const l = FEED[r];
            const a = AGENTS[r % AGENTS.length];
            return (
              <li key={`${r}-${t}`} className={`pop-in flex items-center gap-3 rounded-2xl border border-line p-3 ${k === 0 ? "bg-cream" : "bg-white opacity-90"}`} style={{ animationDelay: `${k * 60}ms` }}>
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-extrabold ${l.score >= 80 ? "bg-coral text-ink" : "bg-canvas text-ink"}`}>{l.score}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2"><span className="truncate text-sm font-bold">{l.who}</span><span className="shrink-0 rounded-full bg-canvas px-2 py-0.5 text-[11px] font-semibold text-slate">{l.src}</span></span>
                  <span className="block truncate text-sm text-slate">{l.want}</span>
                </span>
                <span className={`hidden shrink-0 items-center gap-1.5 rounded-full py-1 pl-1 pr-2.5 text-xs font-bold sm:flex ${a.c}`}>
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-white/70 text-[10px]">{a.i}</span>{a.name}
                </span>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 flex items-start gap-3 rounded-2xl bg-ink p-3.5 text-white">
          <Icon name="clock" className="mt-0.5 h-4 w-4 shrink-0 text-coral" />
          <p className="text-sm"><span className="font-bold">{AGENTS[rows[0] % AGENTS.length].name}</span> has 15 minutes to call {FEED[rows[0]].who.split(" ")[0]}. Not called in time? The lead moves to the next agent.</p>
        </div>
      </Card>
    </div>
  );
}

/** Lead rotation: a lead nobody calls moves on. */
export function RotationViz() {
  const steps = [
    { at: "0:00", text: "Bayut lead given to Omar", sub: "Call task due in 15 minutes", icon: "zap" as const },
    { at: "0:15", text: "Not called yet", sub: "Counted in your working hours, Dubai time", icon: "clock" as const },
    { at: "0:15", text: "Passed to Priya, the next in turn", sub: "Priya gets an alert and the call task", icon: "arrowRight" as const },
    { at: "0:21", text: "Priya called. Connected.", sub: "Logged on the lead's timeline", icon: "check" as const },
  ];
  const t = useTicker(steps.length + 1, 1600);
  return (
    <Card label="A lead nobody calls in time passes to the next agent, then a manager or the shared pool">
      <div className="flex items-center justify-between"><p className="font-bold">Lead rotation</p><Sample /></div>
      <ol className="relative mt-4 space-y-3 before:absolute before:bottom-4 before:left-[19px] before:top-4 before:w-px before:bg-line">
        {steps.map((s, i) => {
          const on = i < t;
          return (
            <li key={s.text} className={`relative flex items-start gap-3 transition-opacity duration-500 ${on ? "opacity-100" : "opacity-30"}`}>
              <span className={`relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors duration-500 ${on ? (i === 3 ? "bg-stage-qualified text-[#04613f]" : i === 1 ? "bg-coral text-ink" : "bg-ink text-white") : "bg-canvas text-slate"}`}><Icon name={s.icon} className="h-4 w-4" /></span>
              <span className="pt-0.5">
                <span className="flex items-baseline gap-2"><span className="text-sm font-bold">{s.text}</span><span className="font-mono text-xs text-slate">{s.at}</span></span>
                <span className="block text-sm text-slate">{s.sub}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

/** The lead score building up from the details on the lead. */
export function ScoreViz() {
  const parts: [string, number][] = [["Source: Property Finder", 22], ["Phone number", 15], ["Budget given", 15], ["Budget AED 3M or more", 10], ["Area: Dubai Hills", 8], ["Wants to buy", 5], ["Property type and bedrooms", 7], ["Wrote a real message", 5]];
  const t = useTicker(parts.length + 3, 700);
  const shown = Math.min(t, parts.length);
  const total = parts.slice(0, shown).reduce((s, [, n]) => s + n, 0);
  return (
    <Card label="A lead's score from 0 to 100, added up from its source, phone, budget, area and message">
      <div className="flex items-center justify-between"><p className="font-bold">Lead score</p><Sample /></div>
      <div className="mt-4 flex items-end gap-4">
        <p className="text-6xl font-extrabold tabular-nums leading-none">{total}</p>
        <div className="mb-1 flex-1">
          <div className="h-3 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-gradient-to-r from-coral to-coral-dark transition-[width] duration-500" style={{ width: `${total}%` }} /></div>
          <p className="mt-1.5 text-sm font-bold text-coral-dark">{total >= 80 ? "Hot: call first" : total >= 50 ? "Warm" : "Cool"}</p>
        </div>
      </div>
      <ul className="mt-4 grid gap-1.5 sm:grid-cols-2">
        {parts.map(([k, n], i) => (
          <li key={k} className={`flex items-center justify-between rounded-xl px-3 py-1.5 text-sm transition-all duration-300 ${i < shown ? "bg-cream opacity-100" : "opacity-25"}`}>
            <span className="truncate">{k}</span><span className="ml-2 font-bold tabular-nums text-coral-dark">+{n}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The pipeline board with a card moving through the stages. */
export function BoardViz() {
  const cols = [["New", "bg-stage-new"], ["Follow-up", "bg-stage-follow"], ["Qualified", "bg-stage-qualified"], ["Viewing", "bg-stage-proposal"], ["Won", "bg-stage-won"]] as const;
  const t = useTicker(cols.length, 1500);
  const filler: Record<number, string[]> = { 0: ["Ravi K.", "Chloe M."], 1: ["James W."], 2: ["Ahmed H."], 3: [], 4: ["Mona S."] };
  return (
    <Card label="The lead board: drag leads from New through Follow-up, Qualified and Viewing to Won" className="overflow-hidden">
      <div className="flex items-center justify-between"><p className="font-bold">Leads board</p><Sample /></div>
      <div className="mt-4 grid grid-cols-5 gap-2">
        {cols.map(([name, bg], c) => (
          <div key={name} className="min-w-0 rounded-xl bg-canvas p-1.5">
            <p className={`truncate rounded-lg px-1.5 py-1 text-[11px] font-bold ${bg}`}>{name}</p>
            <div className="mt-1.5 min-h-[9.5rem] space-y-1.5">
              {c === t && (
                <div key={t} className="pop-in rounded-lg border-2 border-coral bg-white p-1.5 shadow-md">
                  <p className="truncate text-[11px] font-bold">Fatima A.</p>
                  <p className="truncate text-[10px] text-slate">Villa · AED 6M</p>
                  <p className="mt-1 w-fit rounded bg-coral px-1 text-[10px] font-bold">91</p>
                </div>
              )}
              {filler[c].map((n) => (
                <div key={n} className="rounded-lg border border-line bg-white p-1.5">
                  <p className="truncate text-[11px] font-bold">{n}</p>
                  <p className="h-1.5 w-2/3 rounded bg-canvas" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

/** A brochure sent on WhatsApp, then the open alert. */
export function BrochureViz() {
  const t = useTicker(4, 1800);
  return (
    <Card label="A branded brochure sent on WhatsApp, and an alert when the client opens it" className="relative">
      <div className="flex items-center justify-between"><p className="font-bold">Brochure</p><Sample /></div>
      <div className="mt-4 grid grid-cols-[7rem_minmax(0,1fr)] gap-4 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
        <div className="float-y overflow-hidden rounded-xl border border-line bg-ink text-white">
          <div className="h-16 bg-gradient-to-br from-coral to-violet sm:h-20" />
          <div className="space-y-1 p-2.5">
            <p className="text-[11px] font-bold">Hills Park Residences</p>
            <p className="text-[10px] text-white/60">Prepared for Elena</p>
            <p className="h-1 w-3/4 rounded bg-white/20" /><p className="h-1 w-1/2 rounded bg-white/20" />
            <div className="flex items-center gap-1.5 pt-1"><span className="h-4 w-4 rounded-full bg-coral" /><span className="text-[10px]">Sara · RERA card</span></div>
          </div>
        </div>
        <div className="flex min-w-0 flex-col justify-center gap-2">
          <p className={`w-fit max-w-full rounded-2xl rounded-br-sm bg-[#dcf8c6] px-3 py-2 text-sm transition-opacity duration-500 ${t >= 1 ? "opacity-100" : "opacity-0"}`}>Hi Elena, here is the brochure for Hills Park, with prices and the payment plan.</p>
          <p className={`text-xs text-slate transition-opacity duration-500 ${t >= 1 ? "opacity-100" : "opacity-0"}`}>Sent on WhatsApp · orqad.link/b/k7x2</p>
        </div>
      </div>
      <div className={`mt-4 flex items-start gap-3 rounded-2xl bg-ink p-3.5 text-white transition-all duration-500 ${t >= 2 ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`}>
        <span className="relative mt-0.5 flex h-2.5 w-2.5 shrink-0"><span className="pulse-ring absolute inset-0 rounded-full bg-coral" /><span className="relative h-2.5 w-2.5 rounded-full bg-coral" /></span>
        <p className="text-sm"><span className="font-bold">Elena opened your brochure</span> on mobile, just now. A good moment to call.</p>
      </div>
    </Card>
  );
}

/** The fair price check against Land Department sales. */
export function FairPriceViz() {
  const cases = [
    { area: "2 bed · Dubai Marina", ask: 2.35, median: 2.3, verdict: "In line with the market", tone: "bg-stage-qualified text-[#04613f]" },
    { area: "1 bed · JVC", ask: 1.12, median: 0.92, verdict: "22% above recent sales", tone: "bg-coral text-ink" },
    { area: "3 bed · Arabian Ranches", ask: 4.1, median: 4.6, verdict: "11% below recent sales", tone: "bg-violet-soft text-violet" },
  ];
  const t = useTicker(cases.length, 3000);
  const c = cases[t];
  const lo = c.median * 0.6, hi = c.median * 1.4;
  const pos = (v: number) => `${Math.max(2, Math.min(98, ((v - lo) / (hi - lo)) * 100))}%`;
  return (
    <Card label="An asking price compared with the median of Dubai Land Department sales for the same community and bedrooms">
      <div className="flex items-center justify-between"><p className="font-bold">Fair price check</p><Sample /></div>
      <p className="mt-3 text-sm text-slate">{c.area} · asking <span className="font-bold text-ink">AED {c.ask.toFixed(2)}M</span></p>
      <div className="relative mt-8 h-3 rounded-full bg-gradient-to-r from-violet-soft via-stage-qualified to-peach">
        <span className="absolute -top-1 h-5 rounded-md border-2 border-dashed border-[#04613f]/60" style={{ left: pos(c.median * 0.9), width: `calc(${pos(c.median * 1.1)} - ${pos(c.median * 0.9)})` }} />
        <span className="absolute -top-7 -translate-x-1/2 whitespace-nowrap text-[11px] font-bold text-slate transition-all duration-700" style={{ left: pos(c.median) }}>Median AED {c.median.toFixed(2)}M</span>
        <span className="absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-ink shadow-md transition-all duration-700" style={{ left: pos(c.ask) }} />
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <span key={t} className={`pop-in rounded-full px-3 py-1 text-sm font-bold ${c.tone}`}>{c.verdict}</span>
        <span className="text-xs text-slate">From DLD sales in the last 12 months</span>
      </div>
    </Card>
  );
}

/** Commission split on a booked deal. Bars grow when the card scrolls into view. */
export function CommissionViz() {
  const rows: [string, string, number, string][] = [
    ["Co-broker (50%)", "AED 24,000", 50, "bg-slate/50"],
    ["Agent: Sara (60% of the rest)", "AED 14,400", 30, "bg-coral"],
    ["Company", "AED 9,600", 20, "bg-violet"],
  ];
  return (
    <Card label="A deal's commission split between a co-broker, the agent and the company">
      <div className="flex items-center justify-between"><p className="font-bold">Deal: 2 bed, Marina Gate</p><Sample /></div>
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        {[["Price", "AED 2.4M"], ["Commission", "2%"], ["Total", "AED 48,000"]].map(([k, v]) => <span key={k} className="rounded-full bg-canvas px-3 py-1"><span className="text-slate">{k}</span> <span className="font-bold">{v}</span></span>)}
      </div>
      <ul className="mt-4 space-y-3">
        {rows.map(([k, v, w, bg]) => (
          <li key={k}>
            <div className="flex justify-between text-sm"><span>{k}</span><span className="font-bold tabular-nums">{v}</span></div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-canvas"><div className={`grow-x h-full rounded-full ${bg}`} style={{ width: `${w * 2}%` }} /></div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center gap-2 text-sm">
        {["Booked", "Invoiced", "Collected"].map((s, i) => (
          <span key={s} className={`flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${i < 2 ? "bg-ink text-white" : "border border-dashed border-line text-slate"}`}>{i < 2 && <Icon name="check" className="h-3.5 w-3.5" />}{s}</span>
        ))}
      </div>
    </Card>
  );
}

/** An AI voice call, transcript appearing line by line, then the summary. */
export function VoiceCallViz() {
  const lines: [("ai" | "lead"), string][] = [
    ["ai", "Hi Karim, it's Layla from Palm Homes. You asked about Sobha Hartland. Is now a good time?"],
    ["lead", "Yes. I want a 2 bed, but I need a payment plan."],
    ["ai", "There's a 60/40 plan from AED 1.9M. Would a viewing on Saturday suit you?"],
    ["lead", "Saturday morning works."],
  ];
  const t = useTicker(lines.length + 3, 1500);
  return (
    <div role="img" aria-label="An AI voice call with a transcript and a summary saved afterwards" className="min-h-[26rem] rounded-3xl bg-white p-4 text-ink sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-bold"><span className="grid h-8 w-8 place-items-center rounded-full bg-violet text-white"><Icon name="phone" className="h-4 w-4" /></span>AI call · Karim A.</p>
        <Sample />
      </div>
      <div className="mt-3 flex h-6 items-center gap-[3px]" aria-hidden>
        {Array.from({ length: 36 }, (_, i) => <span key={i} className="w-1 rounded-full bg-violet/70 transition-all duration-300" style={{ height: `${t <= lines.length ? 20 + ((i * 37 + t * 53) % 80) : 15}%` }} />)}
      </div>
      <div className="mt-3 space-y-2">
        {lines.slice(0, Math.min(t, lines.length)).map(([who, s], i) => (
          <p key={i} className={`pop-in w-fit max-w-[88%] rounded-2xl px-3 py-2 text-sm ${who === "ai" ? "rounded-bl-sm bg-violet-soft" : "ml-auto rounded-br-sm bg-canvas"}`}>{s}</p>
        ))}
      </div>
      {t > lines.length && (
        <div className="pop-in mt-3 rounded-2xl bg-ink p-3.5 text-sm text-white">
          <p className="font-bold text-coral">Summary saved</p>
          <p className="mt-1 text-white/80">Wants a 2 bed with a payment plan, up to AED 1.9M. Viewing Saturday morning. Recording and transcript on the lead.</p>
        </div>
      )}
    </div>
  );
}

/** Nova: a plain request, then a change that waits for you to confirm. */
export function NovaViz() {
  const ask = "Give Priya every Bayut lead in JVC nobody has called this week";
  const t = useTicker(Math.ceil(ask.length / 3) + 36, 90);
  const typed = ask.slice(0, Math.min(ask.length, t * 3));
  const done = t * 3 >= ask.length + 6;
  return (
    <Card label="Nova, the assistant: a request in plain words, and the change waiting for you to confirm">
      <div className="flex items-center justify-between"><p className="flex items-center gap-2 font-bold"><LogoMark size={22} /> Ask Nova</p><Sample /></div>
      <p className={`mt-4 min-h-[3.5rem] rounded-2xl border border-line bg-cream px-4 py-3 text-sm ${done ? "" : "caret"}`}>{typed}</p>
      <div className={`mt-3 rounded-2xl border border-violet/30 bg-violet-soft p-4 transition-all duration-500 ${done ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`}>
        <p className="text-sm"><span className="font-bold text-violet">Nova:</span> I found 7 leads. Reassign them to Priya and add a call task for each?</p>
        <div className="mt-3 flex gap-2">
          <span className="rounded-full bg-violet px-4 py-1.5 text-sm font-bold text-white">Confirm</span>
          <span className="rounded-full border border-violet/30 px-4 py-1.5 text-sm font-semibold text-violet">Cancel</span>
        </div>
      </div>
    </Card>
  );
}
