import { LEVELS, type Level } from "@/lib/team";

const TONE: Record<Level, string> = {
  owner: "bg-ink text-white",
  head: "bg-violet text-white",
  manager: "bg-violet-soft text-violet",
  agent: "bg-peach text-brand-dark",
  support: "bg-slate-100 text-slate-600",
};

export function LevelPill({ level }: { level: Level }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONE[level]}`}>{LEVELS[level].label}</span>;
}

export function Bar({ label, done, target }: { label: string; done: number; target: number }) {
  const pct = target ? Math.min(100, Math.round((done / target) * 100)) : 0;
  const hit = target > 0 && done >= target;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-xs">
        <span className="text-slate-500">{label}</span>
        <span className="tabular-nums">
          <b className="font-display text-base">{done}</b>
          <span className="text-slate-400"> / {target || "no target"}</span>
        </span>
      </div>
      <div className="h-2 rounded-full bg-canvas">
        <div className={`h-2 rounded-full ${hit ? "bg-mint" : "bg-brand"}`} style={{ width: `${target ? Math.max(3, pct) : 0}%` }} />
      </div>
      {hit && <p className="mt-1 text-[11px] font-medium text-brand-dark">Target reached ✓</p>}
    </div>
  );
}
