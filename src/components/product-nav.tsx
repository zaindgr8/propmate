"use client";

import Link from "next/link";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Icon } from "@/components/icons";
import { canManageEngage, isActive, navFor } from "@/engage/components/shell/nav";
import type { SessionUser } from "@/engage/lib/auth/modules";

type IconName = Parameters<typeof Icon>[0]["name"];
export type CrmSection = { title: string | null; items: readonly { href: string; label: string; icon: IconName }[] };
type Product = { key: string; label: string; home: string; soon?: boolean };

/** Pages that belong to Engage; everything else in the app is CRM (or shared, like Settings). */
const ENGAGE_PATHS = ["/engage", "/whatsapp", "/calls", "/proptech"];
export const isEngagePath = (p: string) => ENGAGE_PATHS.some((r) => p === r || p.startsWith(`${r}/`));
const isEmailPath = (p: string) => p === "/email" || p.startsWith("/email/");
const isSeoPath = (p: string) => p === "/seo" || p.startsWith("/seo/");
/** Pages that belong to no product: opening one keeps the menu of the product you came from. */
const SHARED_PATHS = ["/admin", "/profile", "/notifications", "/leads", "/pipeline", "/reports", "/whatsapp/analytics", "/calls/analytics", "/team", "/whatsapp/team", "/integrations", "/billing", "/settings", "/engage/settings"];
const isSharedPath = (p: string) => SHARED_PATHS.some((r) => p === r || p.startsWith(`${r}/`));
const LAST_PRODUCT = "orqad.product";
const noSubscribe = () => () => {};

/**
 * The sidebar menu: a switcher between the products this company has (CRM, Engage, more later),
 * then the menu of the product you're in.
 */
export function ProductNav({
  products, crm, engage, engageError, email, seo = null, isPlatformAdmin, showStart = false,
}: {
  products: Product[];
  crm: CrmSection[] | null;
  seo?: CrmSection[] | null;
  email: CrmSection[] | null;
  engage: SessionUser | null;
  engageError: string | null;
  isPlatformAdmin: boolean;
  /** Owners and managers see Get started, Integrations and Billing in the CRM Admin section. */
  showStart?: boolean;
}) {
  const path = usePathname();
  const params = useSearchParams();
  const chParam = params.get("channel");
  const inboxChannel = chParam === "instagram" || (!chParam && (params.get("c") ?? "").startsWith("instagram:")) ? "instagram" : "whatsapp";
  // "Get started" belongs to every product: keep the menu of whichever product the company has.
  const last = useSyncExternalStore(noSubscribe, () => sessionStorage.getItem(LAST_PRODUCT) ?? "", () => "");
  const own = isSharedPath(path) ? null : isEngagePath(path) ? "engage" : isEmailPath(path) ? "email" : isSeoPath(path) ? "seo" : null;
  const fallback = crm ? "crm" : email ? "email" : seo ? "seo" : "engage";
  const current = own ?? (isSharedPath(path) && products.some((p) => p.key === last && !p.soon) ? last : fallback);
  useEffect(() => { if (own || (!isSharedPath(path) && crm)) sessionStorage.setItem(LAST_PRODUCT, own ?? "crm"); }, [own, path, crm]);
  const live = products.filter((p) => !p.soon);
  const [folded, toggle] = useFolded();
  const engageTab = path === "/engage/settings" ? (params.get("tab") ?? "connections") : null;
  // Shared sections: their Engage tab lights the same menu entry.
  const at = (href: string) => path === href || path.startsWith(`${href}/`)
    || (href === "/reports" && (path === "/whatsapp/analytics" || path === "/calls/analytics")) || (href === "/team" && path === "/whatsapp/team")
    || (href === "/integrations" && engageTab === "connections") || (href === "/billing" && engageTab === "billing") || (href === "/settings" && engageTab === "general");
  const ic = (name: IconName) => <Icon name={name} className="h-4 w-4 shrink-0" />;

  const sections: Sec[] = [];
  const menu = current === "crm" ? crm : current === "email" ? email : current === "seo" ? seo : null;
  menu?.forEach((sec) => sections.push({
    id: `${current}:${sec.title ?? "home"}`, title: sec.title,
    items: sec.items.map((n) => ({ href: n.href, label: n.label, icon: ic(n.icon), active: at(n.href) })),
  }));
  if (current === "engage" && engage) {
    navFor(engage).forEach((sec, i) => sections.push({
      id: `engage:${sec.title ?? i}`, title: sec.title ?? null,
      items: sec.items.map((n) => {
        const I = n.icon;
        // The inbox is one page with two sidebar entries: WhatsApp (/whatsapp) and Instagram (?channel=instagram).
        const active = n.href.startsWith("/whatsapp?channel=")
          ? path === "/whatsapp" && inboxChannel === new URLSearchParams(n.href.split("?")[1]).get("channel")
          : n.href === "/whatsapp" ? path === "/whatsapp" && inboxChannel === "whatsapp" : isActive(n.href, path);
        return { href: n.href, label: n.label, hint: n.hint, icon: <I size={16} className="shrink-0" />, active };
      }),
    }));
  }

  // Admin: each product has its own, so CRM and Engage settings never mix.
  const admin: Item[] = [];
  if (current === "engage" && engage) {
    const boss = canManageEngage(engage);
    if (boss) admin.push({ href: "/engage/setup", label: "Get started", icon: ic("sparkles"), active: at("/engage/setup") });
    admin.push({ href: "/reports", label: "Analytics", hint: "Leads, sales, chats, calls and the AI agent", icon: ic("chart"), active: at("/reports") });
    admin.push({ href: "/team", label: "Team", hint: "One team for every product: people, targets and how chats are shared out", icon: ic("target"), active: at("/team") });
    // The same Integrations, Billing and Settings as CRM; each opens on a tab for the Engage side too.
    if (boss) admin.push(
      { href: "/integrations", label: "Integrations", icon: ic("zap"), active: at("/integrations") },
      { href: "/billing", label: "Billing", icon: ic("wallet"), active: at("/billing") },
    );
    admin.push({ href: "/settings", label: "Settings", icon: ic("settings"), active: at("/settings") });
  } else if (current === "crm" && crm) {
    if (showStart) admin.push({ href: "/start", label: "Get started", icon: ic("sparkles"), active: at("/start") });
    admin.push({ href: "/reports", label: "Analytics", icon: ic("chart"), active: at("/reports") });
    admin.push({ href: "/team", label: "Team", icon: ic("target"), active: at("/team") });
    if (showStart) admin.push(
      { href: "/integrations", label: "Integrations", icon: ic("zap"), active: at("/integrations") },
      { href: "/billing", label: "Billing", icon: ic("wallet"), active: at("/billing") },
    );
    admin.push({ href: "/settings", label: "Settings", icon: ic("settings"), active: at("/settings") });
  }
  if (isPlatformAdmin) admin.push({ href: "/admin", label: "Admin panel", icon: ic("shield"), active: at("/admin") });
  if (admin.length) sections.push({ id: `${current}:admin`, title: showStart || isPlatformAdmin ? "Admin" : "Workspace", items: admin, admin: true });

  return (
    <>
      {live.length > 1 && (
        <div className="mx-3 mb-3 hidden rounded-xl bg-white/5 p-1 md:flex" role="tablist" aria-label="Orqad AI products">
          {products.map((p) =>
            p.soon ? (
              <span key={p.key} title={`${p.label}: coming soon`} className="flex-1 cursor-default rounded-lg px-2 py-1.5 text-center text-xs font-semibold text-white/25">
                {p.label}
              </span>
            ) : (
              <Link
                key={p.key}
                href={p.home}
                role="tab"
                aria-selected={current === p.key}
                className={`flex-1 rounded-lg px-2 py-1.5 text-center text-xs font-semibold transition ${
                  current === p.key ? "bg-coral text-ink shadow" : "text-white/60 hover:text-white"
                }`}
              >
                {p.label}
              </Link>
            ),
          )}
        </div>
      )}
      <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-y-auto md:pb-0">
        {sections.map((sec) => (
          <Section key={sec.id} title={sec.title} collapsed={!!sec.title && folded.has(sec.id)} onToggle={() => toggle(sec.id)} admin={sec.admin}>
            {sec.items.map((n) => (
              <Link key={n.href} href={n.href} title={n.hint} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                n.active ? "bg-white/10 font-semibold text-white shadow-[inset_3px_0_0_#ff7b5c]" : "text-white/65 hover:bg-white/5 hover:text-white"
              }`}>
                {n.icon}
                {n.label}
              </Link>
            ))}
          </Section>
        ))}
        {current === "engage" && !engage && (
          <p className="px-3 py-2 text-xs text-white/60">{engageError ?? "Engage isn't available right now."}</p>
        )}
        {current === "crm" && !crm && <p className="px-3 py-2 text-xs text-white/60">CRM isn&apos;t switched on for your company.</p>}
        {current === "email" && !email && <p className="px-3 py-2 text-xs text-white/60">Email isn&apos;t switched on for your company.</p>}
      </nav>
    </>
  );
}

type Item = { href: string; label: string; icon: React.ReactNode; active: boolean; hint?: string };
type Sec = { id: string; title: string | null; items: Item[]; admin?: boolean };

/** Which sidebar sections are folded, kept on this device. */
const FOLD_KEY = "orqad.nav.folded";
const FOLD_EVENT = "orqad-nav-folded";
const subscribeFold = (cb: () => void) => {
  window.addEventListener(FOLD_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(FOLD_EVENT, cb); window.removeEventListener("storage", cb); };
};
function useFolded() {
  const raw = useSyncExternalStore(subscribeFold, () => localStorage.getItem(FOLD_KEY) ?? "", () => "");
  const folded = useMemo(() => new Set(raw ? raw.split("|") : []), [raw]);
  const toggle = (id: string) => {
    const next = new Set(folded);
    if (next.has(id)) next.delete(id); else next.add(id);
    localStorage.setItem(FOLD_KEY, [...next].join("|"));
    window.dispatchEvent(new Event(FOLD_EVENT));
  };
  return [folded, toggle] as const;
}

/** A sidebar section whose title folds it away (on phones the menu is one row, so nothing folds there). */
function Section({ title, collapsed, onToggle, admin, children }: { title: string | null; collapsed: boolean; onToggle: () => void; admin?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex gap-1 md:mb-2 md:flex-col ${admin ? "md:mt-auto md:border-t md:border-white/10 md:pt-2" : ""}`}>
      {title && (
        <button type="button" onClick={onToggle} aria-expanded={!collapsed}
          className="hidden items-center justify-between rounded-md px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-white/40 transition hover:text-white/80 md:flex">
          {title}
          <svg viewBox="0 0 16 16" className={`h-3.5 w-3.5 transition-transform ${collapsed ? "-rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4 6 4 4 4-4" /></svg>
        </button>
      )}
      <div className={`flex gap-1 md:flex-col ${collapsed ? "md:hidden" : ""}`}>{children}</div>
    </div>
  );
}
