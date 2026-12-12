"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Icon } from "@/components/icons";
import { NavLink } from "@/components/nav-link";
import { isActive, navFor } from "@/engage/components/shell/nav";
import type { SessionUser } from "@/engage/lib/auth/modules";

type IconName = Parameters<typeof Icon>[0]["name"];
export type CrmSection = { title: string | null; items: readonly { href: string; label: string; icon: IconName }[] };
type Product = { key: string; label: string; home: string; soon?: boolean };

/** Pages that belong to Engage; everything else in the app is CRM (or shared, like Settings). */
const ENGAGE_PATHS = ["/engage", "/whatsapp", "/calls", "/proptech"];
export const isEngagePath = (p: string) => ENGAGE_PATHS.some((r) => p === r || p.startsWith(`${r}/`));
const isEmailPath = (p: string) => p === "/email" || p.startsWith("/email/");
const isSeoPath = (p: string) => p === "/seo" || p.startsWith("/seo/");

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
  /** Owners and managers get the "Get started" guide at the top of every product's menu. */
  showStart?: boolean;
}) {
  const path = usePathname();
  const params = useSearchParams();
  const chParam = params.get("channel");
  const inboxChannel = chParam === "instagram" || (!chParam && (params.get("c") ?? "").startsWith("instagram:")) ? "instagram" : "whatsapp";
  // "Get started" belongs to every product: keep the menu of whichever product the company has.
  const current = isEngagePath(path) ? "engage" : isEmailPath(path) ? "email" : isSeoPath(path) ? "seo" : path === "/start" && !crm ? (email ? "email" : seo ? "seo" : "engage") : "crm";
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
        {showStart && (
          <div className="flex gap-1 md:mb-3 md:flex-col">
            <NavLink href="/start">
              <Icon name="sparkles" className="h-4 w-4 shrink-0" />
              Get started
            </NavLink>
          </div>
        )}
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
        {isPlatformAdmin && (
          <div className="flex gap-1 md:mb-3 md:flex-col">
            <SectionTitle>Admin</SectionTitle>
            <NavLink href="/admin">
              <Icon name="shield" className="h-4 w-4 shrink-0" />
              Admin panel
            </NavLink>
          </div>
        )}
      </nav>
    </>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <p className="hidden px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-white/40 md:block">{children}</p>;
}
