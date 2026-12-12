"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Icon } from "@/components/icons";
import { NavLink } from "@/components/nav-link";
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
/** Admin pages shared by every product: opening one keeps the menu of the product you came from. */
const SHARED_PATHS = ["/start", "/team", "/integrations", "/settings", "/admin", "/profile", "/notifications"];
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
  /** Owners and managers see Get started and Integrations in the Admin section. */
  showStart?: boolean;
}) {
  const path = usePathname();
  const params = useSearchParams();
  const chParam = params.get("channel");
  const inboxChannel = chParam === "instagram" || (!chParam && (params.get("c") ?? "").startsWith("instagram:")) ? "instagram" : "whatsapp";
  // "Get started" belongs to every product: keep the menu of whichever product the company has.
  const last = useSyncExternalStore(noSubscribe, () => sessionStorage.getItem(LAST_PRODUCT) ?? "", () => "");
  const own = isEngagePath(path) ? "engage" : isEmailPath(path) ? "email" : isSeoPath(path) ? "seo" : null;
  const fallback = crm ? "crm" : email ? "email" : seo ? "seo" : "engage";
  const current = own ?? (isSharedPath(path) && products.some((p) => p.key === last && !p.soon) ? last : fallback);
  useEffect(() => { if (own || (!isSharedPath(path) && crm)) sessionStorage.setItem(LAST_PRODUCT, own ?? "crm"); }, [own, path, crm]);
  const live = products.filter((p) => !p.soon);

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
        {(current === "crm" ? crm : current === "email" ? email : current === "seo" ? seo : null)?.map((section) => (
          <div key={section.title ?? "home"} className="flex gap-1 md:mb-3 md:flex-col">
            {section.title && <SectionTitle>{section.title}</SectionTitle>}
            {section.items.map((n) => (
              <NavLink key={n.href} href={n.href}>
                <Icon name={n.icon} className="h-4 w-4 shrink-0" />
                {n.label}
              </NavLink>
            ))}
          </div>
        ))}
        {current === "engage" && engage && navFor(engage).map((section, i) => (
          <div key={section.title ?? `s${i}`} className="flex gap-1 md:mb-3 md:flex-col">
            {section.title && <SectionTitle>{section.title}</SectionTitle>}
            {section.items.map((n) => {
              // The inbox is one page with two sidebar entries: WhatsApp (/whatsapp) and Instagram (?channel=instagram).
              const active = n.href.startsWith("/whatsapp?channel=")
                ? path === "/whatsapp" && inboxChannel === new URLSearchParams(n.href.split("?")[1]).get("channel")
                : n.href === "/whatsapp"
                  ? path === "/whatsapp" && inboxChannel === "whatsapp"
                  : !n.href.includes("?") && isActive(n.href, path);
              const I = n.icon;
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  title={n.hint}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                    active ? "bg-white/10 font-semibold text-white shadow-[inset_3px_0_0_#ff7b5c]" : "text-white/65 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <I size={16} className="shrink-0" />
                  {n.label}
                </Link>
              );
            })}
          </div>
        ))}
        {current === "engage" && !engage && (
          <p className="px-3 py-2 text-xs text-white/60">{engageError ?? "Engage isn't available right now."}</p>
        )}
        {current === "crm" && !crm && <p className="px-3 py-2 text-xs text-white/60">CRM isn&apos;t switched on for your company.</p>}
        {current === "email" && !email && <p className="px-3 py-2 text-xs text-white/60">Email isn&apos;t switched on for your company.</p>}
        {/* One Admin section, the same in every product. */}
        {(() => {
          const engageAdmin = !!engage && canManageEngage(engage);
          const items: { href: string; label: string; icon: IconName; active: boolean }[] = [
            ...(showStart ? [{ href: "/start", label: "Get started", icon: "sparkles" as const }] : []),
            ...(crm ? [{ href: "/team", label: "Team", icon: "target" as const }] : []),
            ...(crm && showStart ? [{ href: "/integrations", label: "Integrations", icon: "zap" as const }] : []),
            { href: "/settings", label: "Settings", icon: "settings" as const },
            ...(engageAdmin ? [{ href: "/engage/settings", label: "Engage settings", icon: "chat" as const }, { href: "/engage/settings?tab=billing", label: "Billing", icon: "wallet" as const }] : []),
            ...(isPlatformAdmin ? [{ href: "/admin", label: "Admin panel", icon: "shield" as const }] : []),
          ].map((i) => ({
            ...i,
            active: i.href.startsWith("/engage/settings")
              ? path === "/engage/settings" && (params.get("tab") === "billing") === i.href.endsWith("billing")
              : path === i.href || path.startsWith(`${i.href}/`),
          }));
          return (
            <div className="flex gap-1 md:mb-3 md:mt-auto md:flex-col md:border-t md:border-white/10 md:pt-2">
              <SectionTitle>{showStart || isPlatformAdmin ? "Admin" : "Workspace"}</SectionTitle>
              {items.map((n) => (
                <Link key={n.href} href={n.href} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                  n.active ? "bg-white/10 font-semibold text-white shadow-[inset_3px_0_0_#ff7b5c]" : "text-white/65 hover:bg-white/5 hover:text-white"
                }`}>
                  <Icon name={n.icon} className="h-4 w-4 shrink-0" />
                  {n.label}
                </Link>
              ))}
            </div>
          );
        })()}
      </nav>
    </>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <p className="hidden px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-white/40 md:block">{children}</p>;
}
