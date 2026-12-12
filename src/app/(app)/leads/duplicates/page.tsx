import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { canManage, requireUser } from "@/server/auth";
import { findDuplicates } from "@/server/leads/merge";
import { formatPhone, SOURCE_LABELS, STATUS_LABELS, timeAgo } from "@/lib/labels";
import { PageHeader } from "@/components/ui";
import { MergeForm } from "./merge-button";

export const metadata: Metadata = { title: "Duplicate leads" };

export default async function DuplicatesPage() {
  const session = await requireUser();
  if (!canManage(session.user.role)) redirect("/leads");
  const groups = await findDuplicates(session);
  const shown = groups.slice(0, 25);
  return (
    <>
      <Link href="/leads" className="text-sm text-slate-500 hover:text-brand">← Leads</Link>
      <PageHeader
        title="Duplicate leads"
        subtitle={groups.length ? `${groups.length} ${groups.length === 1 ? "person looks" : "people look"} to be in your leads more than once. The notes, tasks, messages and deals of all of them move to the one you keep.` : undefined}
      />
      {groups.length === 0 ? (
        <div className="card p-12 text-center"><p className="font-display text-lg font-bold">No duplicates</p><p className="mt-1 text-sm text-slate-500">No two leads share a phone number or email.</p></div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {shown.map((g) => (
            <MergeForm
              key={g.map((x) => x.lead.id).join()}
              leads={g.map(({ lead: l, agent }) => ({
                id: l.id,
                name: l.name,
                line: [l.phone && formatPhone(l.phone), l.email].filter(Boolean).join(" · "),
                detail: [STATUS_LABELS[l.status], SOURCE_LABELS[l.source], agent ?? "Unassigned", `active ${timeAgo(l.lastActivityAt)}`].join(" · "),
              }))}
            />
          ))}
        </div>
      )}
      {groups.length > shown.length && <p className="mt-4 text-sm text-slate-500">Showing the first {shown.length}. Merge these to see the rest.</p>}
    </>
  );
}
