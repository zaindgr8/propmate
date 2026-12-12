import Link from "next/link";

/** Analytics is one section for every product: sales and leads, and (with Engage) chats and the AI agent. */
export function AnalyticsSwitch({ on, chats }: { on: "sales" | "chats"; chats: boolean }) {
  if (!chats) return null;
  const tab = (active: boolean) => `whitespace-nowrap rounded-md px-3 py-1 ${active ? "bg-ink text-white" : "text-slate-600 hover:bg-canvas"}`;
  return (
    <div className="flex w-fit rounded-lg border border-line bg-white p-1 text-sm" role="group" aria-label="Analytics for">
      <Link href="/reports" aria-current={on === "sales" ? "page" : undefined} className={tab(on === "sales")}>Leads &amp; sales</Link>
      <Link href="/whatsapp/analytics" aria-current={on === "chats" ? "page" : undefined} className={tab(on === "chats")}>Chats &amp; AI agent</Link>
    </div>
  );
}
