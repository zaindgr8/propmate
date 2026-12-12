import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { siteOrigin } from "@/server/origin";
import { webhookUrl } from "@/server/inbound/receive";
import { loadSetup, progress } from "@/server/setup";
import { orgHasProduct } from "@/server/products";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import { WebsiteForm } from "./website-form";

export const metadata: Metadata = { title: "Get started" };

export default async function StartPage() {
  const session = await requireUser();
  const { user, org } = session;
  const manager = canManage(user.role) || user.isPlatformAdmin;

  if (!manager) {
    return (
      <>
        <PageHeader title="Get started" />
        <p className="card p-5 text-sm text-slate-600">Your owner or manager sets up the company&apos;s connections. Start with your <Link href="/leads" className="text-brand underline">leads</Link>.</p>
      </>
    );
  }

  const hasCrm = orgHasProduct(org, "crm");
  const [origin, website] = await Promise.all([
    siteOrigin(),
    hasCrm
      ? db
          .select({ token: schema.leadConnections.token, eventCount: schema.leadConnections.eventCount })
          .from(schema.leadConnections)
          .where(and(eq(schema.leadConnections.orgId, org.id), eq(schema.leadConnections.kind, "webhook"), eq(schema.leadConnections.source, "website")))
          .limit(1)
      : [],
  ]);
  // Engage has its own Get started (/engage/setup): this one is the CRM's.
  const groups = (await loadSetup(session, null)).filter((g) => g.key !== "engage");
  const p = progress(groups);
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 100;
  let n = 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Get started" subtitle={`Everything ${org.name} needs to connect, in one place. Each step ticks itself off when it's working.`} />

      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-semibold">{p.done === p.total ? "All set up 🎉" : `${p.done} of ${p.total} steps done`}</p>
          <p className="text-sm text-slate-500">{pct}%</p>
        </div>
        <div className="mt-3 h-2 rounded-full bg-canvas">
          <div className="h-2 rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} />
        </div>
      </section>

      {groups.map((g) => (
        <section key={g.key} className="card overflow-hidden">
          <h2 className="border-b border-line px-5 py-3 font-semibold">{g.title}</h2>
          <ol className="divide-y divide-line">
            {g.steps.map((s) => {
              n++;
              return (
                <li key={s.key} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                      s.done ? "bg-brand text-white" : "bg-canvas text-slate-500 ring-1 ring-line"
                    }`}
                  >
                    {s.done ? <Icon name="check" className="h-4 w-4" /> : n}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm font-medium ${s.done ? "text-brand-dark" : ""}`}>
                      {s.title}
                      {s.optional && <span className="ml-2 rounded-full bg-canvas px-2 py-0.5 text-[11px] font-normal text-slate-500">Optional</span>}
                    </p>
                    <p className="text-xs text-slate-500">{s.body}</p>
                  </div>
                  {s.done ? (
                    <Link href={s.href} className="text-xs text-slate-500 hover:text-brand">Done · view</Link>
                  ) : (
                    <Link href={s.href} className="btn-secondary h-9 px-3 text-sm">{s.cta ?? "Set up"}</Link>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      {hasCrm && (
        <section id="website-form" className="card scroll-mt-6 p-5">
          <h2 className="font-semibold">Your website lead form</h2>
          <p className="mb-4 mt-1 text-sm text-slate-500">A ready-made enquiry form. Every submission becomes a lead, assigned by your lead rotation, with spam filtered out.</p>
          <WebsiteForm
            action={website[0] ? webhookUrl(origin, website[0]) : null}
            thanksUrl={`${origin}/thanks`}
            received={website[0]?.eventCount ?? 0}
            canManage={manager}
          />
        </section>
      )}

      <p className="text-center text-sm text-slate-500">
        Stuck on a step? <Link href="/integrations" className="text-brand underline">See every integration</Link> or message the Orqad AI team and we&apos;ll set it up with you.
      </p>
    </div>
  );
}
