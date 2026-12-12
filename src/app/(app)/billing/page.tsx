import type { Metadata } from "next";
import Link from "next/link";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { companyPackages } from "@/server/packages";
import { PageHeader } from "@/components/ui";
import { ENGAGE_TABS, SectionTabs } from "@/components/section-tabs";
import { orgHasProduct } from "@/server/products";
import { formatMoney, nowMs } from "@/lib/labels";
import { fmtDate, productNames } from "@/app/(app)/admin/ui";

export const metadata: Metadata = { title: "Billing" };

const DAY = 86_400_000;

/** The company's CRM plan: package, seats and how long access lasts. Set by the Orqad AI team. */
export default async function BillingPage() {
  const { user, org } = await requireUser();
  if (!canManage(user.role) && !user.isPlatformAdmin) {
    return (
      <>
        <PageHeader title="Billing" />
        <p className="card p-5 text-sm text-slate-600">Your owner or manager looks after billing.</p>
      </>
    );
  }
  const [[{ users }], packages] = await Promise.all([
    db.select({ users: sql<number>`count(*)`.mapWith(Number) }).from(schema.users).where(and(eq(schema.users.orgId, org.id), eq(schema.users.isActive, true))),
    companyPackages(),
  ]);
  const until = org.accessUntil;
  const daysLeft = until ? Math.ceil((until.getTime() - nowMs()) / DAY) : null;
  const full = users >= org.seats;

  return (
    <div className="space-y-6">
      <PageHeader title="Billing" subtitle={`${org.name}'s plan. To change it, contact the Orqad AI team.`} actions={orgHasProduct(org, "engage") ? <SectionTabs tabs={ENGAGE_TABS.billing} on={0} label="Billing" /> : undefined} />

      <section className="card grid gap-px overflow-hidden bg-line p-0 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Package" value={packages.get(org.id) ?? productNames(org.products)} note={packages.has(org.id) ? productNames(org.products) : undefined} />
        <Tile label="Seats used" value={`${users} / ${org.seats}`} note={full ? "All seats are in use" : `${org.seats - users} free`} warn={full} />
        <Tile
          label="Access until"
          value={until ? fmtDate(until) : "No end date"}
          note={daysLeft === null ? "" : daysLeft < 0 ? "Expired" : `${daysLeft} days left`}
          warn={daysLeft !== null && daysLeft < 30}
        />
        <Tile label="Price per year" value={org.annualPrice ? formatMoney(org.annualPrice) : "—"} note="Billed by the Orqad AI team" />
      </section>

      <section className="card p-5 text-sm text-slate-600">
        <h2 className="mb-1 font-semibold text-ink">Need more seats or a longer plan?</h2>
        <p>
          Ask the Orqad AI team and they&apos;ll update your plan. Engage (WhatsApp, Instagram and AI calls) is billed separately
          from its own wallet: open the <Link href="/engage/settings?tab=billing" className="font-medium text-brand underline">Engage wallet</Link> tab.
        </p>
        <p className="mt-3"><Link href="/team" className="text-brand underline">See who uses a seat</Link></p>
      </section>
    </div>
  );
}

function Tile({ label, value, note, warn }: { label: string; value: string; note?: string; warn?: boolean }) {
  return (
    <div className="bg-white p-5">
      <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      {note && <p className={`mt-0.5 text-xs ${warn ? "font-semibold text-coral-dark" : "text-slate-500"}`}>{note}</p>}
    </div>
  );
}
