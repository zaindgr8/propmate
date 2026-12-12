import Link from "next/link";

/** Leads has two views of the same leads: the list and the pipeline board. Filters carry across. */
export function LeadsSwitch({ on, params }: { on: "list" | "pipeline"; params: string }) {
  const tab = (active: boolean) => `whitespace-nowrap rounded-md px-3 py-1 ${active ? "bg-ink text-white" : "text-slate-600 hover:bg-canvas"}`;
  return (
    <div className="flex rounded-lg border border-line bg-white p-1 text-sm" role="group" aria-label="Show leads as">
      <Link href={params ? `/leads?${params}` : "/leads"} aria-current={on === "list" ? "page" : undefined} className={tab(on === "list")}>List</Link>
      <Link href={params ? `/leads/pipeline?${params}` : "/leads/pipeline"} aria-current={on === "pipeline" ? "page" : undefined} className={tab(on === "pipeline")}>Pipeline</Link>
    </div>
  );
}
