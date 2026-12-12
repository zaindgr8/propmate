import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { poolLeads } from "@/server/leads/rotation";
import { formatBudget, PURPOSE_LABELS, SOURCE_LABELS, timeAgo } from "@/lib/labels";
import { PageHeader, ScoreBadge } from "@/components/ui";
import { claimLeadAction } from "./actions";

export const metadata: Metadata = { title: "Lead pool" };

export default async function LeadPoolPage({ searchParams }: { searchParams: Promise<{ taken?: string }> }) {
  const session = await requireUser();
  const { taken } = await searchParams;
  const manager = canManage(session.user.role);
  const [rows, [rot]] = await Promise.all([
    poolLeads(db, session.org.id),
    db.select({ enabled: schema.leadRotation.enabled }).from(schema.leadRotation).where(eq(schema.leadRotation.orgId, session.org.id)).limit(1),
  ]);

  return (
    <>
      <PageHeader
        title="Lead pool"
        subtitle={`${rows.length} ${rows.length === 1 ? "lead" : "leads"} waiting · first to take a lead gets it`}
        actions={<Link href="/leads" className="btn-secondary">All leads</Link>}
      />
      {taken && <p className="card mb-4 bg-coral-soft p-3 text-sm">Someone took that lead a moment before you. Try another one.</p>}
      {!rot?.enabled && manager && (
        <p className="card mb-4 p-3 text-sm text-slate-600">
          Lead rotation is off. <Link href="/settings#rotation" className="font-medium text-brand hover:underline">Turn it on</Link> to send leads nobody calls in time here.
        </p>
      )}
      {rows.length === 0 ? (
        <div className="card p-10 text-center">
          <p className="font-semibold">The pool is empty</p>
          <p className="mt-1 text-sm text-slate-500">Leads that weren&apos;t contacted in time, or old leads with no activity, land here for anyone to take.</p>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((l) => (
            <li key={l.id} className="card flex flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{manager ? <Link href={`/leads/${l.id}`} className="hover:underline">{l.name}</Link> : l.name}</p>
                  <p className="text-xs text-slate-500">{SOURCE_LABELS[l.source]} · pooled {l.pooledAt ? timeAgo(l.pooledAt) : ""}</p>
                </div>
                <ScoreBadge score={l.score} />
              </div>
              <p className="text-sm text-slate-600">
                {[PURPOSE_LABELS[l.purpose], l.bedrooms != null ? `${l.bedrooms}-bed` : null, l.propertyType, l.area].filter(Boolean).join(" · ") || "No details yet"}
              </p>
              <p className="text-sm font-medium">{formatBudget(l.budgetMin, l.budgetMax)}</p>
              <form action={claimLeadAction.bind(null, l.id)} className="mt-auto">
                <button className="btn-primary w-full">Take this lead</button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
