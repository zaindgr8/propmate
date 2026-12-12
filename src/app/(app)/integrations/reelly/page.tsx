import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { PageHeader } from "@/components/ui";
import { ReellyKeyForm } from "./key-form";
import { removeReellyKeyAction } from "./actions";

export const metadata: Metadata = { title: "Reelly off-plan catalogue" };

export default async function ReellyIntegrationPage() {
  const s = await requireUser();
  const manager = canManage(s.user.role);
  const [cred] = await db
    .select({ hint: schema.portalCredentials.hint, note: schema.portalCredentials.note, updatedAt: schema.portalCredentials.updatedAt })
    .from(schema.portalCredentials)
    .where(and(eq(schema.portalCredentials.orgId, s.org.id), eq(schema.portalCredentials.portal, "reelly")))
    .limit(1);

  return (
    <>
      <Link href="/integrations" className="text-sm text-slate-500 hover:text-ink">← Integrations</Link>
      <div className="mt-4">
        <PageHeader title="Reelly off-plan catalogue" subtitle="Every UAE off-plan launch inside Orqad AI CRM: prices, payment plans, handover dates, brochures and floor plans, refreshed daily by Reelly." />
      </div>
      <div className="grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="card space-y-4 p-6">
          {cred ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-mint bg-mint-soft/50 px-4 py-3 text-sm">
              <span>
                <span className="font-semibold text-brand-dark">Connected</span> · key ending {cred.hint}
                {cred.note ? ` · ${cred.note}` : ""}
              </span>
              <div className="flex items-center gap-3">
                <Link href="/offplan" className="font-semibold text-brand hover:underline">Open catalogue</Link>
                {manager && (
                  <form action={removeReellyKeyAction}>
                    <button className="text-xs text-slate-500 underline hover:text-coral-dark">Disconnect</button>
                  </form>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-600">Connect your company&apos;s Reelly account. Orqad AI CRM reads projects with your key, so you see exactly what your Reelly plan includes.</p>
          )}
          {manager ? <ReellyKeyForm connected={!!cred} /> : <p className="text-sm text-slate-500">Ask an owner or manager to connect Reelly.</p>}
        </section>
        <aside className="card h-fit space-y-3 p-5 text-sm">
          <p className="font-semibold">How to get your key</p>
          <ol className="list-decimal space-y-1.5 pl-4 text-slate-600">
            <li>Sign in at <a href="https://app.reelly.ai/settings/api" target="_blank" rel="noreferrer" className="text-brand hover:underline">app.reelly.ai</a>.</li>
            <li>Open Settings → API and copy your key.</li>
            <li>Paste it here. Orqad AI CRM checks it with Reelly before saving and stores it encrypted.</li>
          </ol>
          <p className="text-xs text-slate-500">The free Reelly key shows a sample of projects. A paid Reelly plan unlocks the full catalogue and unit-level availability.</p>
        </aside>
      </div>
    </>
  );
}
