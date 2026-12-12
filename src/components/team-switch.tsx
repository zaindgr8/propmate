import Link from "next/link";

/** Team is one section for every product: people and targets, and (with Engage) how chats are shared out. */
export function TeamSwitch({ on, chats }: { on: "people" | "chats"; chats: boolean }) {
  if (!chats) return null;
  const tab = (active: boolean) => `whitespace-nowrap rounded-md px-3 py-1 ${active ? "bg-ink text-white" : "text-slate-600 hover:bg-canvas"}`;
  return (
    <div className="flex w-fit rounded-lg border border-line bg-white p-1 text-sm" role="group" aria-label="Team">
      <Link href="/team" aria-current={on === "people" ? "page" : undefined} className={tab(on === "people")}>People &amp; targets</Link>
      <Link href="/whatsapp/team" aria-current={on === "chats" ? "page" : undefined} className={tab(on === "chats")}>Chat sharing</Link>
    </div>
  );
}
