import Link from "next/link";

/** Tabs for a section every product shares, e.g. Billing: the plan and seats, and the Engage wallet. */
export const ENGAGE_TABS = {
  integrations: [{ href: "/integrations", label: "Lead sources" }, { href: "/engage/settings", label: "WhatsApp, Instagram & calls" }],
  billing: [{ href: "/billing", label: "Plan & seats" }, { href: "/engage/settings?tab=billing", label: "Engage wallet" }],
  settings: [{ href: "/settings", label: "Company & account" }, { href: "/engage/settings?tab=general", label: "Engage workspace" }],
} as const;

export function SectionTabs({ tabs, on, label }: { tabs: readonly { href: string; label: string }[]; on: number; label: string }) {
  const tab = (active: boolean) => `whitespace-nowrap rounded-md px-3 py-1 ${active ? "bg-ink text-white" : "text-slate-600 hover:bg-canvas"}`;
  return (
    <div className="flex w-fit rounded-lg border border-line bg-white p-1 text-sm" role="group" aria-label={label}>
      {tabs.map((t, i) => <Link key={t.href} href={t.href} aria-current={i === on ? "page" : undefined} className={tab(i === on)}>{t.label}</Link>)}
    </div>
  );
}
