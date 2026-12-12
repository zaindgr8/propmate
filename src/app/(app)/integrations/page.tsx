import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { INTEGRATION_GROUPS, INTEGRATIONS } from "@/lib/integrations";
import { PageHeader } from "@/components/ui";
import { ENGAGE_TABS, SectionTabs } from "@/components/section-tabs";
import { orgHasProduct } from "@/server/products";
import { RequestActivation } from "@/components/request-activation";

export const metadata: Metadata = { title: "Integrations" };

export default async function IntegrationsPage() {
  const session = await requireUser();
  const open = await db
    .select({ feature: schema.supportRequests.feature })
    .from(schema.supportRequests)
    .where(and(eq(schema.supportRequests.orgId, session.org.id), eq(schema.supportRequests.status, "open")));
  const requested = new Set(open.map((r) => r.feature));
  const live = INTEGRATIONS.filter((i) => i.status !== "soon").length;

  return (
    <>
      <PageHeader title="Integrations" subtitle={`${live} working now · ${INTEGRATIONS.length - live} coming soon`} actions={orgHasProduct(session.org, "engage") && canManage(session.user.role) ? <SectionTabs tabs={ENGAGE_TABS.integrations} on={0} label="Integrations" /> : undefined} />

      {INTEGRATION_GROUPS.map((group) => (
        <section key={group} className="mb-8">
          <h2 className="mb-3 text-sm font-semibold text-slate-500">{group}</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {INTEGRATIONS.filter((i) => i.group === group).map((i) => (
              <article key={i.key} id={i.key} className="card flex scroll-mt-6 flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-semibold">{i.name}</h3>
                  {i.status === "live" ? (
                    <span className="shrink-0 rounded-full bg-mint-soft px-2 py-0.5 text-[11px] font-semibold text-brand-dark">Working</span>
                  ) : i.status === "partial" ? (
                    <span className="shrink-0 rounded-full bg-mint-soft px-2 py-0.5 text-[11px] font-semibold text-brand-dark">Works by email</span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-sand px-2 py-0.5 text-[11px] font-semibold text-slate-600">Coming soon</span>
                  )}
                </div>
                <p className="text-sm text-slate-600">{i.summary}</p>
                {i.today && (
                  <p className="rounded-lg bg-canvas px-3 py-2 text-xs text-slate-600">
                    <b className="font-semibold">Today:</b> {i.today}
                  </p>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  {i.status === "live" && i.href ? (
                    <Link href={i.href} className="btn-secondary h-9 px-3 text-sm">Set up</Link>
                  ) : i.status === "partial" && i.href ? (
                    <>
                      <Link href={i.href} className="btn-primary h-9 px-3 text-sm">Set up now</Link>
                      {i.connect && <Link href={i.connect} className="btn-secondary h-9 px-3 text-sm">Direct connect</Link>}
                    </>
                  ) : i.connect ? (
                    <Link href={i.connect} className="btn-secondary h-9 px-3 text-sm">Connect</Link>
                  ) : (
                    <RequestActivation feature={i.key} requested={requested.has(i.key)} />
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}

      <section className="card p-5">
        <h2 className="font-semibold">Need something else?</h2>
        <p className="mb-3 text-sm text-slate-500">Message the Devmate team. We usually reply the same working day.</p>
        <div className="max-w-xl">
          <RequestActivation feature="support" label="Contact support" />
        </div>
      </section>
    </>
  );
}
