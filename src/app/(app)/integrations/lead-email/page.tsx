import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { emailAddress, inboundDomain, recentEvents } from "@/server/inbound/receive";
import { PageHeader } from "@/components/ui";
import { CopyField } from "@/components/integrations/copy-field";
import { CreateConnection } from "@/components/integrations/create-connection";
import { ConnectionControls } from "@/components/integrations/connection-controls";
import { ConnectionEvents } from "@/components/integrations/connection-events";

export const metadata: Metadata = { title: "Lead email address" };

const PORTALS = {
  pf: { name: "Property Finder", filter: "propertyfinder" },
  bayut: { name: "Bayut", filter: "bayut" },
  dubizzle: { name: "Dubizzle", filter: "dubizzle" },
} as const;

export default async function LeadEmailPage({ searchParams }: PageProps<"/integrations/lead-email">) {
  const session = await requireUser();
  const manager = canManage(session.user.role);
  const sp = await searchParams;
  const portal = typeof sp.portal === "string" && sp.portal in PORTALS ? PORTALS[sp.portal as keyof typeof PORTALS] : null;
  const [conn] = await db.select().from(schema.leadConnections).where(and(eq(schema.leadConnections.orgId, session.org.id), eq(schema.leadConnections.kind, "lead_email"))).limit(1);
  const address = conn ? emailAddress(conn) : null;
  const events = conn ? await recentEvents(session.org.id, conn.id) : [];
  const ready = !!inboundDomain();
  const filter = portal ? `from:(${portal.filter})` : "from:(propertyfinder OR bayut OR dubizzle)";

  return (
    <>
      <Link href="/integrations" className="text-sm text-slate-500 hover:text-brand">← Integrations</Link>
      <PageHeader title="Lead email address" subtitle={portal ? `Get ${portal.name} leads into Orqad AI CRM` : "Property Finder, Bayut, Dubizzle and any enquiry email, straight into Orqad AI CRM"} />

      <section className="card p-5">
        <h2 className="font-semibold">Your address</h2>
        <p className="mb-4 text-sm text-slate-500">
          Anything sent or forwarded here becomes a lead. Orqad AI CRM reads the name, phone, email and listing reference, spots which portal it came from, merges repeat enquiries,
          and assigns the lead with a 15-minute call task.
        </p>
        {!ready ? (
          <p className="rounded-lg bg-sand px-3 py-2 text-sm">Lead email addresses are being switched on by Devmate. This page will show your address as soon as it&apos;s ready.</p>
        ) : conn && address ? (
          <div className="space-y-3">
            <CopyField value={address} />
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
              <span>
                {conn.active ? "On" : "Switched off"} · {conn.eventCount} received{conn.lastEventAt ? ` · last ${conn.lastEventAt.toLocaleString("en-GB", { timeZone: "Asia/Dubai", dateStyle: "medium", timeStyle: "short" })}` : ""}
              </span>
              {manager && <ConnectionControls id={conn.id} active={conn.active} />}
            </div>
          </div>
        ) : manager ? (
          <CreateConnection kind="lead_email" label="Create my lead email address" />
        ) : (
          <p className="text-sm text-slate-500">Ask an owner or manager to create your company&apos;s lead email address.</p>
        )}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card min-w-0 p-5">
          <h2 className="font-semibold">Option 1 · Send portal leads here directly</h2>
          <p className="mt-1 text-sm text-slate-500">Fastest, if your portal account lets you choose where lead emails go.</p>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
            <li>Sign in to your {portal ? portal.name : "Property Finder, Bayut or Dubizzle"} account.</li>
            <li>Open the settings for lead or enquiry notifications (sometimes under your profile, users or agents).</li>
            <li>Add your Orqad AI CRM lead email address as a notification email, and save.</li>
            <li>Send yourself a test enquiry from one of your listings. It appears below within a minute.</li>
          </ol>
          <p className="mt-3 text-xs text-slate-500">Can&apos;t find the setting? Use option 2, or ask your portal account manager to add the address for you.</p>
        </section>

        <section className="card min-w-0 p-5">
          <h2 className="font-semibold">Option 2 · Forward from Gmail or Outlook</h2>
          <p className="mt-1 text-sm text-slate-500">Works with any portal. Only portal emails are forwarded, nothing else.</p>
          <h3 className="mt-4 text-sm font-semibold">Gmail</h3>
          <ol className="mt-1 list-decimal space-y-1.5 pl-5 text-sm">
            <li>Gmail → ⚙️ Settings → See all settings → <b>Forwarding and POP/IMAP</b> → <b>Add a forwarding address</b>. Paste your Orqad AI CRM address → Next → Proceed.</li>
            <li>Gmail sends a confirmation code to Orqad AI CRM. <b>It appears below under &ldquo;What arrived&rdquo;.</b> Type it into Gmail and press Verify.</li>
            <li>In the Gmail search box type <code className="rounded bg-canvas px-1">{filter}</code> → click the options icon → <b>Create filter</b> → tick <b>Forward it to</b> your Orqad AI CRM address → Create filter.</li>
          </ol>
          <h3 className="mt-4 text-sm font-semibold">Outlook / Microsoft 365</h3>
          <ol className="mt-1 list-decimal space-y-1.5 pl-5 text-sm">
            <li>Outlook → Settings → Mail → <b>Rules</b> → Add new rule.</li>
            <li>Condition: <b>From</b> contains {portal ? portal.filter : "propertyfinder, bayut, dubizzle"}.</li>
            <li>Action: <b>Forward to</b> your Orqad AI CRM address → Save.</li>
          </ol>
          <p className="mt-3 text-xs text-slate-500">If Outlook refuses, your IT admin may need to allow forwarding outside the company.</p>
          <h3 className="mt-4 text-sm font-semibold">Zoho Mail</h3>
          <ol className="mt-1 list-decimal space-y-1.5 pl-5 text-sm">
            <li>Zoho Mail → Settings → <b>Filters</b> → New filter.</li>
            <li>When <b>Sender</b> contains {portal ? portal.filter : "propertyfinder, bayut or dubizzle"} → action <b>Forward to</b> your Orqad AI CRM address → Save.</li>
            <li>If Zoho asks to verify the address, the verification email appears below under &ldquo;What arrived&rdquo;. Open its link or copy its code.</li>
          </ol>
          <h3 className="mt-4 text-sm font-semibold">Any other email (company domain, cPanel, Yahoo…)</h3>
          <p className="mt-1 text-sm">
            Look for <b>Filters</b>, <b>Rules</b> or <b>Forwarding</b> in your mail settings and forward emails from the portal to your Orqad AI CRM address. Any confirmation email from your provider shows below.
          </p>
        </section>
      </div>

      {conn && (
        <section className="card mt-6 p-5">
          <h2 className="mb-3 font-semibold">What arrived</h2>
          <ConnectionEvents events={events} empty="Nothing yet. Send a test enquiry or set up forwarding, and it shows here." />
        </section>
      )}
    </>
  );
}
