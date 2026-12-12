import Link from "next/link";

/** Analytics is one section for every product: leads and sales, and (with Engage) chats and calls. */
export function AnalyticsSwitch({ on, chats }: { on: "sales" | "chats" | "calls"; chats: boolean }) {
  if (!chats) return null;
  const tab = (active: boolean) => `whitespace-nowrap rounded-md px-3 py-1 ${active ? "bg-ink text-white" : "text-slate-600 hover:bg-canvas"}`;
  const tabs = [
    { key: "sales", href: "/reports", label: "Leads & sales" },
    { key: "chats", href: "/whatsapp/analytics", label: "Chats" },
    { key: "calls", href: "/calls/analytics", label: "Calls" },
  ] as const;
  return (
    <div className="flex w-fit rounded-lg border border-line bg-white p-1 text-sm" role="group" aria-label="Analytics for">
      {tabs.map((t) => <Link key={t.key} href={t.href} aria-current={on === t.key ? "page" : undefined} className={tab(on === t.key)}>{t.label}</Link>)}
    </div>
  );
}
