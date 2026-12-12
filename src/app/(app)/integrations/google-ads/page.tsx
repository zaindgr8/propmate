import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { siteOrigin } from "@/server/origin";
import { recentEvents, webhookUrl } from "@/server/inbound/receive";
import { PageHeader } from "@/components/ui";
import { CopyField } from "@/components/integrations/copy-field";
import { CreateConnection } from "@/components/integrations/create-connection";
import { ConnectionControls } from "@/components/integrations/connection-controls";
import { ConnectionEvents } from "@/components/integrations/connection-events";

export const metadata: Metadata = { title: "Google Ads lead forms" };

export default async function GoogleAdsPage() {
  const session = await requireUser();
  const manager = canManage(session.user.role);
  const origin = await siteOrigin();
  const [conn] = await db.select().from(schema.leadConnections).where(and(eq(schema.leadConnections.orgId, session.org.id), eq(schema.leadConnections.kind, "google_ads"))).limit(1);
  const events = conn ? await recentEvents(session.org.id, conn.id) : [];

  return (
    <>
      <Link href="/integrations" className="text-sm text-slate-500 hover:text-brand">← Integrations</Link>
      <PageHeader title="Google Ads lead forms" subtitle="Leads from your Google Ads lead forms arrive in Orqad AI CRM instantly. No Zapier needed." />

      <section className="card p-5">
        {conn ? (
          <div className="space-y-4">
            <CopyField label="Webhook URL" value={webhookUrl(origin, conn)} />
            <CopyField label="Key" value={conn.secret ?? ""} />
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
              <span>
                {conn.active ? "On" : "Switched off"} · {conn.eventCount} received
              </span>
              {manager && <ConnectionControls id={conn.id} active={conn.active} />}
            </div>
          </div>
        ) : manager ? (
          <>
            <p className="mb-3 text-sm text-slate-500">Create your connection to get a webhook URL and key for Google Ads.</p>
            <CreateConnection kind="google_ads" label="Connect Google Ads" />
          </>
        ) : (
          <p className="text-sm text-slate-500">Ask an owner or manager to connect Google Ads.</p>
        )}
      </section>

      <section className="card mt-6 p-5">
        <h2 className="font-semibold">Set it up in Google Ads (2 minutes)</h2>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm">
          <li>In Google Ads, open your campaign&apos;s <b>lead form</b> asset and edit it.</li>
          <li>Find <b>Lead delivery options</b> (or <b>Export leads from Google Ads</b>) → <b>Webhook integration</b>.</li>
          <li>Paste the <b>Webhook URL</b> and the <b>Key</b> from above.</li>
          <li>Press <b>Send test data</b>. &ldquo;Test lead received ✓&rdquo; appears below. Then save the form.</li>
        </ol>
        <p className="mt-3 text-xs text-slate-500">Use the same URL and key for every lead form. Leads are marked as Google Ads and named after the campaign.</p>
      </section>

      {conn && (
        <section className="card mt-6 p-5">
          <h2 className="mb-3 font-semibold">What arrived</h2>
          <ConnectionEvents events={events} empty="Nothing yet. Press Send test data in Google Ads." />
        </section>
      )}
    </>
  );
}
