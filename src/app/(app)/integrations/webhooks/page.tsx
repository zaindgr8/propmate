import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { siteOrigin } from "@/server/origin";
import { recentEvents, webhookUrl } from "@/server/inbound/receive";
import { SOURCE_LABELS } from "@/lib/labels";
import { PageHeader } from "@/components/ui";
import { CopyField } from "@/components/integrations/copy-field";
import { CreateConnection } from "@/components/integrations/create-connection";
import { ConnectionControls } from "@/components/integrations/connection-controls";
import { ConnectionEvents } from "@/components/integrations/connection-events";

export const metadata: Metadata = { title: "Webhooks" };

export default async function WebhooksPage() {
  const session = await requireUser();
  const manager = canManage(session.user.role);
  const origin = await siteOrigin();
  const hooks = await db
    .select()
    .from(schema.leadConnections)
    .where(and(eq(schema.leadConnections.orgId, session.org.id), eq(schema.leadConnections.kind, "webhook")))
    .orderBy(desc(schema.leadConnections.createdAt));
  const events = await Promise.all(hooks.map((h) => recentEvents(session.org.id, h.id, 5)));

  return (
    <>
      <Link href="/integrations" className="text-sm text-slate-500 hover:text-brand">← Integrations</Link>
      <PageHeader title="Webhooks" subtitle="A web address for each source. Paste it into any tool that can send leads to a URL." />

      <section className="card p-5">
        <h2 className="font-semibold">How it works</h2>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm">
          <li>Create a webhook below and pick where its leads come from.</li>
          <li>Paste its address into your website form, landing page builder, Make, n8n, Zapier or a portal that supports webhooks.</li>
          <li>Send a test. It shows under the webhook within seconds.</li>
        </ol>
        <p className="mt-3 text-sm text-slate-500">
          Send JSON or a form post with a name and a phone or email. Common field names are understood automatically (name, full_name, first_name, phone, mobile, email, message, budget,
          area, reference).
        </p>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-ink p-3 font-mono text-xs text-white/90">{`{ "name": "Ahmed Khan", "phone": "050 123 4567", "email": "ahmed@example.com", "message": "2-bed in Marina", "reference": "PF-12345" }`}</pre>
        {manager && (
          <div className="mt-5 border-t border-line pt-5">
            <CreateConnection kind="webhook" label="Create webhook" />
          </div>
        )}
      </section>

      <div className="mt-6 space-y-4">
        {hooks.map((h, i) => (
          <section key={h.id} className="card min-w-0 p-5">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">{h.name}</h2>
                <p className="text-xs text-slate-500">
                  Leads marked as {SOURCE_LABELS[h.source]} · {h.active ? "On" : "Switched off"} · {h.eventCount} received
                </p>
              </div>
              {manager && <ConnectionControls id={h.id} active={h.active} />}
            </div>
            <CopyField value={webhookUrl(origin, h)} />
            <div className="mt-4">
              <ConnectionEvents events={events[i]} empty="Nothing received yet." />
            </div>
          </section>
        ))}
        {hooks.length === 0 && <p className="text-center text-sm text-slate-500">No webhooks yet.</p>}
      </div>
    </>
  );
}
