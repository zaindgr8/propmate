import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { requirePlatformAdmin } from "@/server/auth";
import { formatMoney, formatPhone, nowMs, ORG_STATUS_LABELS, timeAgo } from "@/lib/labels";
import { engageByCompany } from "@/engage/lib/tenant/companies";
import { companyPackages } from "@/server/packages";
import { LinkEngageForm } from "./access-form";
import { approveOrgAction, openEngageAction, suspendOrgAction } from "./actions";
import { resolveSupportRequestAction } from "@/app/(app)/support-actions";
import { setPortalKeyStatusAction } from "@/app/(app)/integrations/portal-key-actions";
import { integrationName } from "@/lib/integrations";
import { fmtDate, productNames, StatusPill } from "./ui";

export const metadata: Metadata = { title: "Admin · Companies" };

const DAY = 86_400_000;

export default async function AdminHome({ searchParams }: PageProps<"/admin">) {
  const session = await requirePlatformAdmin();
  const sp = await searchParams;
  const filter = typeof sp.status === "string" ? sp.status : "all";

  const O = schema.organizations;
  const rowsQuery = db
    .select({
      org: O,
      users: sql<number>`(select count(*) from ${schema.users} u where u.org_id = organizations.id and u.is_active)`.mapWith(Number),
      leads: sql<number>`(select count(*) from ${schema.leads} l where l.org_id = organizations.id)`.mapWith(Number),
      owner: sql<string | null>`(select u.email from ${schema.users} u where u.org_id = organizations.id and u.role = 'owner' order by u.created_at limit 1)`,
      ownerName: sql<string | null>`(select u.name from ${schema.users} u where u.org_id = organizations.id and u.role = 'owner' order by u.created_at limit 1)`,
      ownerPhone: sql<string | null>`(select u.phone from ${schema.users} u where u.org_id = organizations.id and u.role = 'owner' order by u.created_at limit 1)`,
    })
    .from(O)
    .where(filter === "all" ? undefined : sql`${O.status}::text = ${filter}`)
    .orderBy(sql`case ${O.status}::text when 'pending' then 0 when 'active' then 1 when 'suspended' then 2 else 3 end`, desc(O.createdAt));

  const R = schema.supportRequests;
  const requestsQuery = db
    .select({ r: R, org: schema.organizations.name, orgId: schema.organizations.id, user: schema.users.name, email: schema.users.email, phone: schema.users.phone })
    .from(R)
    .innerJoin(schema.organizations, eq(schema.organizations.id, R.orgId))
    .leftJoin(schema.users, eq(schema.users.id, R.userId))
    .where(eq(R.status, "open"))
    .orderBy(desc(R.createdAt))
    .limit(50);

  const keysQuery = db
    .select({ k: schema.portalCredentials, org: schema.organizations.name, orgId: schema.organizations.id })
    .from(schema.portalCredentials)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.portalCredentials.orgId))
    .orderBy(desc(schema.portalCredentials.updatedAt))
    .limit(50);

  const [rows, engage, onPackage, requests, keys, others] = await Promise.all([
    rowsQuery, engageByCompany(), companyPackages(), requestsQuery, keysQuery,
    filter === "all" ? null : db.select({ status: O.status, seats: O.seats, annualPrice: O.annualPrice, accessUntil: O.accessUntil }).from(O),
  ]);
  const plain = others ?? rows.map((r) => r.org);
  const now = nowMs();
  const active = plain.filter((o) => o.status === "active");
  const stats = [
    { label: "Active companies", value: String(active.length) },
    { label: "Waiting for approval", value: String(plain.filter((o) => o.status === "pending").length), alert: true },
    { label: "Paid seats", value: String(active.reduce((a, o) => a + o.seats, 0)) },
    { label: "Yearly revenue", value: formatMoney(active.reduce((a, o) => a + (o.annualPrice ?? 0), 0)) },
    { label: "Ending in 30 days", value: String(active.filter((o) => o.accessUntil && o.accessUntil.getTime() - now < 30 * DAY).length) },
  ];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Devmate admin</p>
          <h1 className="mt-1 text-3xl font-bold">Companies</h1>
          <p className="mt-1 text-sm text-slate-500">Approve or reject sign-ups, and decide what each company can use, for how many people and until when.</p>
        </div>
        <Link href="/admin/new" className="btn-primary h-10">+ New company</Link>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="card p-4">
            <p className="text-xs text-slate-500">{s.label}</p>
            <p className={`mt-1 font-display text-2xl font-bold ${s.alert && s.value !== "0" ? "text-coral-dark" : ""}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {requests.length > 0 && (
        <section className="card mt-6 p-5">
          <h2 className="font-semibold">Requests from companies <span className="ml-1 rounded-full bg-coral-soft px-2 py-0.5 text-xs text-coral-dark">{requests.length} open</span></h2>
          <p className="text-xs text-slate-500">Features they want switched on, and support messages. Contact them, then mark done.</p>
          <ul className="mt-3 divide-y divide-line">
            {requests.map(({ r, org, orgId, user, email, phone }) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p>
                    <Link href={`/admin/${orgId}`} className="font-medium hover:text-brand">{org}</Link> · <b className="font-semibold">{integrationName(r.feature)}</b>
                  </p>
                  <p className="text-xs text-slate-500">
                    {user ?? "Deleted user"}
                    {email ? ` · ${email}` : ""}
                    {phone ? ` · ${phone}` : ""} · {fmtDate(r.createdAt)}
                  </p>
                  {r.message && <p className="mt-1 max-w-2xl whitespace-pre-wrap text-slate-600">{r.message}</p>}
                </div>
                <form action={resolveSupportRequestAction.bind(null, r.id)}>
                  <button className="btn-secondary h-8 px-3 text-xs">Mark done</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      {keys.length > 0 && (
        <section className="card mt-6 p-5">
          <h2 className="font-semibold">Portal API keys from companies</h2>
          <p className="text-xs text-slate-500">Stored encrypted. Switch each connection on, then mark it connected so the company sees it.</p>
          <ul className="mt-3 divide-y divide-line">
            {keys.map(({ k, org, orgId }) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p>
                    <Link href={`/admin/${orgId}`} className="font-medium hover:text-brand">{org}</Link> · {k.portal === "property_finder" ? "Property Finder" : "Bayut / Dubizzle"} · key ending{" "}
                    <span className="font-mono">{k.hint}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {k.status === "connected" ? "Connected" : k.status === "failed" ? "Not working" : "Waiting to be switched on"} · {fmtDate(k.updatedAt)}
                    {k.note ? ` · ${k.note}` : ""}
                  </p>
                </div>
                <div className="flex gap-2">
                  {k.status !== "connected" && (
                    <form action={setPortalKeyStatusAction.bind(null, k.id, "connected")}>
                      <button className="btn-primary h-8 px-3 text-xs">Mark connected</button>
                    </form>
                  )}
                  {k.status !== "failed" && (
                    <form action={setPortalKeyStatusAction.bind(null, k.id, "failed")} className="flex gap-1">
                      <input name="note" placeholder="Why (shown to company)" className="input h-8 w-44 text-xs" />
                      <button className="btn-secondary h-8 px-3 text-xs">Not working</button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <nav className="mt-6 flex gap-1 text-sm">
        {["all", "pending", "active", "suspended", "rejected"].map((f) => (
          <Link key={f} href={f === "all" ? "/admin" : `/admin?status=${f}`} className={`rounded-lg px-3 py-1.5 ${filter === f ? "bg-ink text-white" : "text-slate-600 hover:bg-white"}`}>
            {f === "all" ? "All" : ORG_STATUS_LABELS[f as schema.OrgStatus]}
          </Link>
        ))}
      </nav>

      <div className="card mt-3 overflow-x-auto">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">Company</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Package</th>
              <th className="px-4 py-3 font-medium">Seats used</th>
              <th className="px-4 py-3 font-medium">Access until</th>
              <th className="px-4 py-3 font-medium">Price / year</th>
              <th className="px-4 py-3 font-medium">Leads</th>
              <th className="px-4 py-3 font-medium">Chats</th>
              <th className="px-4 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(({ org, users, leads, owner, ownerName, ownerPhone }) => {
              const expired = org.accessUntil && org.accessUntil.getTime() < now;
              const soon = org.accessUntil && !expired && org.accessUntil.getTime() - now < 30 * DAY;
              return (
                <tr key={org.id} className="hover:bg-canvas/60">
                  <td className="px-4 py-3">
                    <Link href={`/admin/${org.id}`} className="font-medium hover:text-brand">{org.name}</Link>
                    <p className="text-xs text-slate-500">{ownerName ? `${ownerName} · ` : ""}{owner ?? "No owner"}</p>
                    {ownerPhone && (
                      <p className="text-xs">
                        <a href={`tel:+${ownerPhone}`} className="text-brand hover:underline">{formatPhone(ownerPhone)}</a>
                        {" · "}
                        <a href={`https://wa.me/${ownerPhone}`} target="_blank" rel="noreferrer" className="text-brand hover:underline">WhatsApp</a>
                      </p>
                    )}
                    {org.status === "pending" && <p className="text-xs text-coral-dark">Signed up {timeAgo(org.createdAt)}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill status={org.status} />
                  </td>
                  <td className="px-4 py-3">
                    {org.status === "pending" || org.status === "rejected" ? <span className="text-slate-400">—</span> : (
                      <>
                        <p>{onPackage.get(org.id) ?? productNames(org.products)}</p>
                        {onPackage.has(org.id) && onPackage.get(org.id) !== productNames(org.products) && <p className="text-xs text-slate-500">{productNames(org.products)}</p>}
                      </>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    <span className={users > org.seats ? "font-semibold text-coral-dark" : ""}>{users}</span> / {org.seats}
                  </td>
                  <td className={`px-4 py-3 ${expired ? "font-semibold text-coral-dark" : soon ? "text-amber-700" : ""}`}>
                    {org.accessUntil ? fmtDate(org.accessUntil) : "No end date"}
                    {expired && " · ended"}
                  </td>
                  <td className="px-4 py-3 tabular-nums">{org.annualPrice ? formatMoney(org.annualPrice) : "—"}</td>
                  <td className="px-4 py-3 tabular-nums">{leads}</td>
                  <td className="px-4 py-3 tabular-nums">{engage?.byOrg.get(org.id)?.conversations ?? "—"}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      {org.status === "pending" && (
                        <>
                          <Link href={`/admin/${org.id}`} className="btn-primary h-8 px-3 text-xs">Approve</Link>
                          <Link href={`/admin/${org.id}#reject`} className="btn-secondary h-8 px-3 text-xs text-coral-dark">Reject</Link>
                        </>
                      )}
                      {org.status === "suspended" && (
                        <form action={approveOrgAction.bind(null, org.id)}>
                          <button className="btn-primary h-8 px-3 text-xs">Switch back on</button>
                        </form>
                      )}
                      {org.status === "active" && org.id !== session.org.id && (
                        <form action={suspendOrgAction.bind(null, org.id)}>
                          <button className="btn-secondary h-8 px-3 text-xs">Suspend</button>
                        </form>
                      )}
                      {org.status !== "pending" && <Link href={`/admin/${org.id}`} className="btn-secondary h-8 px-3 text-xs">Manage</Link>}
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-slate-500">No companies here.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {!engage && <p className="mt-4 text-sm text-slate-500">Engage can&apos;t be reached right now, so its numbers are missing.</p>}
      {engage && engage.unlinked.length > 0 && (
        <section className="card mt-6 p-5">
          <h2 className="font-semibold">Engage accounts without a company</h2>
          <p className="text-xs text-slate-500">Set up before Engage joined the CRM. Link each to its company to manage both in one place. Link carefully: it can&apos;t be undone here.</p>
          <ul className="mt-3 divide-y divide-line">
            {engage.unlinked.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium">{w.name}</p>
                  <p className="text-xs text-slate-500">{[w.contactEmail, w.status === "active" ? "Active" : w.status === "pending" ? "Waiting" : "Paused", `${w.users} people`, `${w.conversations} chats`].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <LinkEngageForm workspaceId={w.id} companies={rows.filter((r) => r.org.status === "active" && !engage.byOrg.has(r.org.id)).map((r) => ({ id: r.org.id, name: r.org.name }))} />
                  <form action={openEngageAction.bind(null, w.id)}><button className="btn-secondary h-8 px-3 text-xs">Open</button></form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
