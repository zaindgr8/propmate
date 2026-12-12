import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { requireUser } from "@/server/auth";
import { PageHeader } from "@/components/ui";
import { RequestActivation } from "@/components/request-activation";
import { PortalKeyForm } from "@/components/integrations/portal-key-form";
import { MetaPagePicker } from "@/components/integrations/meta-page-picker";
import { WhatsAppConnect } from "@/components/integrations/whatsapp-connect";
import { removePortalKeyAction } from "../../portal-key-actions";
import { disconnectMetaAction, listFacebookPages } from "../meta-actions";
import { recentMetaEvents } from "@/server/meta/connections";
import { metaEnv } from "@/server/meta/graph";
import { canManage } from "@/server/auth";

export const metadata: Metadata = { title: "Connect" };

const PORTALS = {
  "property-finder": {
    name: "Property Finder",
    feature: "pf_leads",
    gives: ["Every lead the moment it arrives, with the listing and agent", "Lead status kept in sync", "Publish and update listings on Property Finder from Orqad AI CRM"],
    signIn: "your Property Finder advertiser account",
    today: { href: "/integrations/lead-email?portal=pf", label: "Use your lead email address" },
    keyPortal: "property_finder" as const,
    whereKey: "In PF Expert, open Developer Resources → API Credentials and create a key. Copy the API key and API secret. Don't see it? Ask your Property Finder account manager to turn on API access for your account.",
    metaKind: null,
  },
  "bayut-dubizzle": {
    name: "Bayut and Dubizzle",
    feature: "bayut_leads",
    gives: ["Email, call and WhatsApp leads from both portals", "One sign-in covers Bayut and Dubizzle", "Publish listings to both from Orqad AI CRM"],
    signIn: "your Bayut / Dubizzle account",
    today: { href: "/integrations/lead-email?portal=bayut", label: "Use your lead email address" },
    keyPortal: "bayut_dubizzle" as const,
    whereKey: "In your Bayut Pro account settings, look for API or integrations and generate a token. Don't see it? Ask your Bayut account manager for API access for your CRM. One token covers Bayut and Dubizzle.",
    metaKind: null,
  },
  meta: {
    name: "Facebook and Instagram lead ads",
    feature: "meta_leads",
    gives: ["Lead form submissions arrive instantly", "Tagged with the campaign and form", "No Zapier account needed"],
    signIn: "Facebook, then pick your Page",
    today: { href: "/integrations/webhooks", label: "Use a webhook with Zapier or Make" },
    keyPortal: null,
    whereKey: null,
    metaKind: "facebook_page" as const,
  },
  whatsapp: {
    name: "WhatsApp Business",
    feature: "whatsapp_api",
    gives: ["One shared WhatsApp inbox for the whole team", "Replies land on the right lead automatically", "Send messages from Orqad AI CRM, with the history on the lead"],
    signIn: "Facebook, then pick your WhatsApp number",
    today: { href: "/leads", label: "Message from a lead's WhatsApp button" },
    keyPortal: null,
    whereKey: null,
    metaKind: "whatsapp" as const,
  },
} as const;

export default async function ConnectPage({ params, searchParams }: PageProps<"/integrations/connect/[portal]">) {
  const session = await requireUser();
  const portal = (await params).portal as keyof typeof PORTALS;
  const p = PORTALS[portal];
  if (!p) notFound();
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;
  const manager = canManage(session.user.role);
  const metaKind = p.metaKind;
  const [connection] = metaKind
    ? await db
        .select()
        .from(schema.metaConnections)
        .where(and(eq(schema.metaConnections.orgId, session.org.id), eq(schema.metaConnections.kind, metaKind)))
        .orderBy(desc(schema.metaConnections.updatedAt))
        .limit(1)
    : [];
  const pages = portal === "meta" && connection?.status === "pending" ? await listFacebookPages() : null;
  const events = metaKind ? await recentMetaEvents(session.org.id, 5) : [];
  const { appId, whatsappConfigId } = metaEnv();
  const [cred] = p.keyPortal
    ? await db
        .select()
        .from(schema.portalCredentials)
        .where(and(eq(schema.portalCredentials.orgId, session.org.id), eq(schema.portalCredentials.portal, p.keyPortal)))
        .limit(1)
    : [];
  const [open] = await db
    .select({ id: schema.supportRequests.id })
    .from(schema.supportRequests)
    .where(and(eq(schema.supportRequests.orgId, session.org.id), eq(schema.supportRequests.feature, p.feature), eq(schema.supportRequests.status, "open")))
    .limit(1);

  return (
    <>
      <Link href="/integrations" className="text-sm text-slate-500 hover:text-brand">← Integrations</Link>
      <PageHeader title={`Connect ${p.name}`} subtitle="One click, then sign in. No setup from Devmate." />
      <div className="grid gap-6 lg:grid-cols-3">
        {p.keyPortal && (
          <section className="card min-w-0 p-5 lg:order-2">
            <p className="eyebrow">Available now</p>
            <h2 className="mt-1 font-semibold">Connect with your API key</h2>
            <p className="mt-2 text-sm text-slate-500">{p.whereKey}</p>
            <div className="mt-4">
              {cred ? (
                <div className="space-y-2 text-sm">
                  <p>
                    Key ending <b className="font-mono">{cred.hint}</b> ·{" "}
                    {cred.status === "connected" ? (
                      <span className="font-semibold text-brand-dark">Connected ✓</span>
                    ) : cred.status === "failed" ? (
                      <span className="font-semibold text-coral-dark">Not working</span>
                    ) : (
                      <span className="font-semibold">Received, being switched on</span>
                    )}
                  </p>
                  {cred.note && <p className="text-xs text-slate-500">{cred.note}</p>}
                  {manager && (
                    <form action={removePortalKeyAction.bind(null, p.keyPortal)}>
                      <button className="text-xs text-coral-dark hover:underline">Remove key</button>
                    </form>
                  )}
                </div>
              ) : manager ? (
                <PortalKeyForm portal={p.keyPortal} />
              ) : (
                <p className="text-sm text-slate-500">Ask an owner or manager to add the key.</p>
              )}
            </div>
          </section>
        )}
        <section className="card min-w-0 p-5 lg:order-3">
          <p className="eyebrow">One-click connection</p>
          <h2 className="mt-1 font-semibold">What you&apos;ll get</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {p.gives.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-slate-500">You&apos;ll press Connect and sign in with {p.signIn}. That&apos;s it.</p>
          {metaKind ? (
            <>
              {error && <p className="mt-3 text-sm text-coral-dark">{error}</p>}
              {connection?.status === "connected" ? (
                <div className="mt-4 space-y-2 text-sm">
                  <p>
                    <b>{connection.name}</b> · <span className="font-semibold text-brand-dark">Connected ✓</span>
                  </p>
                  {connection.phoneNumber && <p className="text-slate-500">Number: {connection.phoneNumber}</p>}
                  <p className="text-xs text-slate-500">
                    {connection.webhookSubscribed ? "Receiving Meta updates." : "Connected, but the Meta webhook subscription needs checking in the Meta app dashboard."}
                    {connection.eventCount > 0 ? ` ${connection.eventCount} event${connection.eventCount === 1 ? "" : "s"} so far.` : " No events yet — send a test lead or message to see it work."}
                  </p>
                  {events.length > 0 && (
                    <ul className="space-y-1 border-t border-line pt-2 text-xs text-slate-600">
                      {events.map((e) => (
                        <li key={e.id}>· {e.summary}</li>
                      ))}
                    </ul>
                  )}
                  {manager && (
                    <form action={disconnectMetaAction.bind(null, metaKind)}>
                      <button className="text-xs text-coral-dark hover:underline">Disconnect</button>
                    </form>
                  )}
                </div>
              ) : portal === "meta" && connection?.status === "pending" ? (
                pages ? (
                  <MetaPagePicker pages={pages} />
                ) : (
                  <div className="mt-4">
                    <p className="text-sm text-slate-500">Facebook sign-in finished, but the Pages could not be listed. The login may have expired.</p>
                    <a href="/api/meta/facebook/login" className="btn-primary mt-3 inline-flex h-10 items-center px-4 text-sm">Sign in with Facebook again</a>
                  </div>
                )
              ) : portal === "meta" ? (
                manager ? (
                  <a href="/api/meta/facebook/login" className="btn-primary mt-4 inline-flex h-10 items-center px-4 text-sm">Connect with Facebook</a>
                ) : (
                  <p className="mt-4 text-sm text-slate-500">Ask an owner or manager to connect the Page.</p>
                )
              ) : portal === "whatsapp" ? (
                manager ? (
                  appId && whatsappConfigId ? (
                    <WhatsAppConnect appId={appId} configId={whatsappConfigId} />
                  ) : (
                    <p className="mt-4 text-sm text-slate-500">WhatsApp signup is not switched on for Orqad AI CRM yet — contact DevMate at management@devmatesolutions.com and we will enable it for your workspace.</p>
                  )
                ) : (
                  <p className="mt-4 text-sm text-slate-500">Ask an owner or manager to connect WhatsApp.</p>
                )
              ) : null}
            </>
          ) : (
            <>
              <button type="button" disabled className="btn-primary mt-4 h-10 cursor-not-allowed px-4 text-sm opacity-50">Connect {p.name}</button>
              <p className="mt-2 text-xs text-slate-500">Waiting for {p.name}&apos;s partner approval for Orqad AI CRM. Ask to be told the moment it&apos;s ready:</p>
              <div className="mt-2">
                <RequestActivation feature={p.feature} requested={!!open} label="Tell me when it's ready" />
              </div>
            </>
          )}
        </section>
        <section className="card min-w-0 p-5 lg:order-1">
          <p className="eyebrow">Works today</p>
          <h2 className="mt-1 font-semibold">Start receiving leads now</h2>
          <p className="mt-2 text-sm text-slate-500">
            You don&apos;t have to wait. Set this up in a few minutes and switch to the direct connection later; nothing is lost.
          </p>
          <Link href={p.today.href} className="btn-secondary mt-4 h-10 px-4 text-sm">{p.today.label} →</Link>
        </section>
      </div>
    </>
  );
}
