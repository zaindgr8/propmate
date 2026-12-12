"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { checkInAction, checkOutAction } from "@/app/(app)/team-actions";

type WorkDay = { day: string; checkInAt: string; checkOutAt: string | null };

const DUBAI = 4 * 3_600_000;
const dayOf = (ms: number) => new Date(ms + DUBAI).toISOString().slice(0, 10);
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });
function hm(ms: number) {
  const m = Math.max(0, Math.round(ms / 60_000));
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}
/** Time worked that day. An open day counts until now only if it's today. */
function worked(d: WorkDay, now: number) {
  const end = d.checkOutAt ? Date.parse(d.checkOutAt) : d.day === dayOf(now) ? now : null;
  return end === null ? null : end - Date.parse(d.checkInAt);
}

/** Check in and out from the dashboard, with today's time and this week at a glance. */
export function WorkHours({ days, initialNow, teamHref }: { days: WorkDay[]; initialNow: number; teamHref?: string }) {
  const [now, setNow] = useState(initialNow);
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const today = dayOf(now);
  const t = days.find((d) => d.day === today);
  const todayMs = t ? (worked(t, now) ?? 0) : 0;

  // Monday to Sunday of this week (Dubai).
  const sinceMonday = (new Date(now + DUBAI).getUTCDay() + 6) % 7;
  const week = Array.from({ length: 7 }, (_, i) => dayOf(now + (i - sinceMonday) * 86_400_000));
  const weekMs = week.reduce((s, day) => {
    const d = days.find((x) => x.day === day);
    return s + (d ? (worked(d, now) ?? 0) : 0);
  }, 0);
  const daysIn = week.filter((day) => days.some((x) => x.day === day && day <= today)).length;
  const max = Math.max(9 * 3_600_000, ...week.map((day) => { const d = days.find((x) => x.day === day); return d ? (worked(d, now) ?? 0) : 0; }));

  const checkIn = () =>
    start(async () => {
      const coords = await new Promise<{ lat: number; lng: number } | null>((resolve) => {
        if (!("geolocation" in navigator)) return resolve(null);
        navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }), () => resolve(null), { timeout: 5000, maximumAge: 300_000 });
      });
      await checkInAction(coords);
    });

  const state = !t ? "out" : t.checkOutAt ? "done" : "in";

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {/* Status and the one button */}
        <div className="flex min-w-0 items-center gap-3">
          <span className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full ${state === "in" ? "bg-emerald-50 text-emerald-600" : "bg-canvas text-slate-400"}`}>
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><circle cx="8" cy="8" r="6" /><path d="M8 4.8V8l2.2 1.4" /></svg>
            {state === "in" && <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500" />}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              {state === "out" ? "Not checked in" : state === "in" ? `Working · ${hm(todayMs)}` : `Day done · ${hm(todayMs)}`}
            </p>
            <p className="text-xs text-slate-500">
              {state === "out" ? "Start your day to log your hours" : state === "in" ? `In since ${clock(t!.checkInAt)}` : `${clock(t!.checkInAt)} – ${clock(t!.checkOutAt!)}`}
            </p>
          </div>
          {state === "out" && (
            <button type="button" onClick={checkIn} disabled={pending} className="btn-primary ml-1 h-8 px-3 text-xs">{pending ? "Checking in…" : "Check in"}</button>
          )}
          {state === "in" && (
            <button type="button" onClick={() => start(() => checkOutAction())} disabled={pending} className="btn-secondary ml-1 h-8 px-3 text-xs">{pending ? "…" : "Check out"}</button>
          )}
        </div>

        {/* This week */}
        <div className="flex items-center gap-5 md:ml-auto">
          <div className="text-right">
            <p className="font-display text-lg font-bold tabular-nums leading-none">{hm(weekMs)}</p>
            <p className="mt-1 text-[11px] text-slate-500">this week · {daysIn} {daysIn === 1 ? "day" : "days"}</p>
          </div>
          <div className="flex h-10 items-end gap-1.5" aria-label="Hours each day this week">
            {week.map((day) => {
              const d = days.find((x) => x.day === day);
              const ms = d ? worked(d, now) : null;
              const label = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
              const tip = d ? `${label}: ${clock(d.checkInAt)} – ${d.checkOutAt ? clock(d.checkOutAt) : day === today ? "now" : "no check-out"}${ms !== null ? ` · ${hm(ms)}` : ""}` : `${label}: no check-in`;
              return (
                <span key={day} title={tip} className="flex flex-col items-center gap-1">
                  <span className="flex h-7 w-3 items-end overflow-hidden rounded-sm bg-canvas">
                    <span className={`w-full rounded-sm ${day === today ? "bg-coral" : d && ms === null ? "bg-amber-300" : "bg-ink/70"}`} style={{ height: `${d ? Math.max(12, ((ms ?? max * 0.3) / max) * 100) : 0}%` }} />
                  </span>
                  <span className={`text-[9px] leading-none ${day === today ? "font-bold text-ink" : "text-slate-400"}`}>{label[0]}</span>
                </span>
              );
            })}
          </div>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-xs font-medium text-slate-500 hover:text-ink">
            {open ? "Hide log" : "Log"}
          </button>
        </div>
      </div>

      {open && (
        <div className="mt-3 border-t border-line pt-3">
          {days.length === 0 ? (
            <p className="text-xs text-slate-500">No check-ins in the last two weeks.</p>
          ) : (
            <ul className="grid gap-x-8 gap-y-1 text-xs sm:grid-cols-2">
              {days.map((d) => {
                const ms = worked(d, now);
                return (
                  <li key={d.day} className="flex items-center justify-between gap-3 py-0.5">
                    <span className="text-slate-500">{new Date(`${d.day}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</span>
                    <span className="tabular-nums text-slate-600">{clock(d.checkInAt)} – {d.checkOutAt ? clock(d.checkOutAt) : d.day === today ? "now" : <span className="text-amber-700">no check-out</span>}</span>
                    <span className="w-16 text-right font-semibold tabular-nums">{ms === null ? "—" : hm(ms)}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {teamHref && <Link href={teamHref} className="mt-2 inline-block text-xs font-medium text-brand hover:underline">Team attendance →</Link>}
        </div>
      )}
    </section>
  );
}
