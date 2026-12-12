import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { and, asc, count, desc, eq, isNull } from "drizzle-orm";
import { loadPeople } from "@/server/team";
import { leads, LEVELS } from "@/lib/team";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { Initials, PageHeader } from "@/components/ui";
import { ENGAGE_TABS, SectionTabs } from "@/components/section-tabs";
import { toggleRoutingAction } from "../actions";
import { TeamForm } from "./team-form";
import { AiAssistant } from "./ai-assistant";
import { AiKeyForm } from "./ai-key-form";
import { companyAi, personalAi } from "@/server/ai/agent";
import { targetLabel } from "@/server/ai/providers";
import { getBrand } from "@/server/brand";
import { BrandStyleForm, ImageUpload } from "./brand-form";
import { RotationForm, type RotationValues } from "./rotation-form";
import { AiFirst } from "./ai-first";
import { orgHasProduct } from "@/server/products";
import { getSettings as engageSettings } from "@/engage/lib/whatsapp/store";
import { AccountForms } from "./account-form";
import { formatPhone } from "@/lib/labels";
import { ROUTES } from "@/server/api/rest";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const session = await requireUser();
  const manager = canManage(session.user.role);
  // The company key opens everything, so it's only for people who may see everything.
  const fullAccess = manager && !session.team;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost:3000"}`;

  const teamQuery = db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      role: schema.users.role,
      brokerCardNo: schema.users.brokerCardNo,
      receivesLeads: schema.users.receivesLeads,
      isActive: schema.users.isActive,
      open: count(schema.leads.id),
    })
    .from(schema.users)
    .leftJoin(schema.leads, eq(schema.leads.assignedToId, schema.users.id))
    .where(eq(schema.users.orgId, session.org.id))
    .groupBy(schema.users.id)
    .orderBy(asc(schema.users.name));

  const tokenQuery = db
    .select({ id: schema.apiTokens.id, name: schema.apiTokens.name, prefix: schema.apiTokens.prefix, readOnly: schema.apiTokens.readOnly, lastUsedAt: schema.apiTokens.lastUsedAt, createdAt: schema.apiTokens.createdAt })
    .from(schema.apiTokens)
    .where(and(eq(schema.apiTokens.userId, session.user.id), isNull(schema.apiTokens.revokedAt)))
    .orderBy(desc(schema.apiTokens.createdAt));

  const pick = (r: Omit<schema.AiSettings, "orgId" | "autoAct" | "encryptedKey" | "updatedById" | "updatedAt">) => ({ provider: r.provider, providerName: r.providerName, baseUrl: r.baseUrl, model: r.model, keyLast4: r.keyLast4 });
  const [team, tokens, [rot], { people }, company, mine, brand] = await Promise.all([
    teamQuery,
    tokenQuery,
    db.select().from(schema.leadRotation).where(eq(schema.leadRotation.orgId, session.org.id)).limit(1),
    loadPeople(session.org.id), companyAi(session.org.id), personalAi(session.user.id), getBrand(session.org.id, session.user.id),
  ]);

  const rotation: RotationValues = {
    enabled: rot?.enabled ?? false,
    minutes: rot?.minutes ?? 15,
    mode: rot?.mode ?? "circulate",
    maxHops: rot?.maxHops ?? 3,
    fallback: rot?.fallback ?? "pool",
    escalateToId: rot?.escalateToId ?? null,
    workHoursOnly: rot?.workHoursOnly ?? true,
    workStart: rot?.workStart ?? 9,
    workEnd: rot?.workEnd ?? 21,
    staleDays: rot?.staleDays ?? null,
    staleAction: rot?.staleAction ?? "remind",
  };

  const example = `curl -X POST ${origin}/api/v1/leads \\
  -H "Authorization: Bearer ${fullAccess ? session.org.apiKey : "<your key or token>"}" \\
  -H "content-type: application/json" \\
  -d '{"name":"Test Lead","phone":"0501112233","source":"website","area":"JVC","budgetMax":1200000}'`;

  return (
    <>
      <PageHeader title="Settings" subtitle={session.org.name} actions={orgHasProduct(session.org, "engage") && canManage(session.user.role) ? <SectionTabs tabs={ENGAGE_TABS.settings} on={0} label="Settings" /> : undefined} />
      <section id="account" className="card mb-6 scroll-mt-6 p-5">
        <h2 className="font-semibold">Your account</h2>
        <p className="mb-4 text-xs text-slate-500">Change your name, sign-in email, mobile and password.</p>
        <AccountForms
          name={session.user.name}
          email={session.user.email}
          phone={session.user.phone ? formatPhone(session.user.phone) : ""}
        />
      </section>
      {brand.ready && (
        <section id="brand" className="card mb-6 scroll-mt-6 p-5">
          <h2 className="font-semibold">Brochure branding</h2>
          <p className="mb-4 text-xs text-slate-500">Your logo, colour and photo appear on every brochure you share.</p>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-5">
              {manager && <ImageUpload kind="logo" src={brand.logo?.url ?? null} label="Company logo" hint="PNG with a see-through background looks best." />}
              <div>
                <ImageUpload kind="photo" src={brand.photo} label="Your photo" hint="Shown with your profile on brochures." />
                <Link href="/profile" className="mt-2 inline-block text-sm font-medium text-brand hover:underline">Edit your agent profile</Link>
              </div>
            </div>
            {manager && <BrandStyleForm accent={brand.accent} design={brand.design ?? "classic"} />}
          </div>
        </section>
      )}
      <section className="card mb-6 flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <p className="eyebrow">Your plan</p>
          <p className="mt-1 font-display text-xl font-bold">
            {team.filter((m) => m.isActive).length} of {session.org.seats} users in use
          </p>
          <p className="text-sm text-slate-500">
            {session.org.accessUntil
              ? `Renews on ${session.org.accessUntil.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dubai" })}`
              : "No end date"}
            {" · Every feature included"}
          </p>
        </div>
        <p className="max-w-xs text-sm text-slate-500">Need more users or want to renew? Contact the Orqad AI team and we&apos;ll update your plan the same day.</p>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section id="team" className="card min-w-0 scroll-mt-6 p-5">
          <h2 className="font-semibold">Team</h2>
          <p className="text-xs text-slate-500">Agents with lead routing on receive new leads by round-robin. <Link href="/team" className="text-brand hover:underline">See who reports to whom</Link></p>
          <ul className="mt-4 divide-y divide-line">
            {team.map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-3">
                <Initials name={m.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{m.name}</p>
                  <p className="truncate text-xs text-slate-500">
                    {m.email}
                    {m.brokerCardNo ? ` · RERA ${m.brokerCardNo}` : ""}
                  </p>
                  {brand.ready && (manager || m.id === session.user.id) && <Link href={m.id === session.user.id ? "/profile" : `/profile/${m.id}`} className="text-xs text-brand hover:underline">Agent profile</Link>}
                </div>
                <div className="text-right text-xs">
                  <p>{LEVELS[people.find((p) => p.id === m.id)?.level ?? m.role].label} · {m.open} leads</p>
                  {manager ? (
                    <form action={toggleRoutingAction.bind(null, m.id)}>
                      <button className={m.receivesLeads ? "text-brand hover:underline" : "text-slate-400 hover:underline"}>
                        {m.receivesLeads ? "Gets new leads" : "Not getting leads"}
                      </button>
                    </form>
                  ) : (
                    <p className="text-slate-500">{m.receivesLeads ? "Gets new leads" : "Not getting leads"}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {manager && <TeamForm owner={session.user.role === "owner"} bosses={people.filter((p) => leads(p.level) && p.level !== "owner")} />}
        </section>

        <section id="api" className="card min-w-0 scroll-mt-6 p-5">
          <h2 className="font-semibold">Orqad AI CRM API</h2>
          <p className="text-xs text-slate-500">
            One key for everything: add leads from your website, Property Finder, Bayut, Meta or Zapier, and read or change leads, tasks, listings, projects, pipeline
            and reports from your own systems. Duplicates are merged automatically.
          </p>
          {fullAccess ? (
            <>
              <p className="label mt-4">Company API key</p>
              <code className="block break-all rounded-lg bg-canvas px-3 py-2 font-mono text-xs">{session.org.apiKey}</code>
              <p className="mt-1 text-xs text-slate-500">Full access to your company&apos;s data. Keep it on your server or in Zapier, never in a web page.</p>
            </>
          ) : (
            <p className="mt-4 text-sm text-slate-500">Ask the owner for the company API key, or create your own personal token below. It sees only what you can see.</p>
          )}
          <p className="label mt-4">Add a lead</p>
          <pre className="overflow-x-auto rounded-lg bg-ink p-3 font-mono text-xs text-white/90">{example}</pre>
          <p className="label mt-4">Read data, e.g. today&apos;s tasks</p>
          <pre className="overflow-x-auto rounded-lg bg-ink p-3 font-mono text-xs text-white/90">{`curl ${origin}/api/v1/tasks?when=today \\
  -H "Authorization: Bearer ${fullAccess ? session.org.apiKey : "<your key or token>"}"`}</pre>
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer font-medium text-brand">All {ROUTES.length + 1} endpoints</summary>
            <ul className="mt-2 space-y-1 font-mono text-xs">
              <li><span className="inline-block w-12 font-semibold">POST</span>/api/v1/leads <span className="font-sans text-slate-500">· Add a lead</span></li>
              {ROUTES.map((r) => (
                <li key={`${r.method} ${r.path}`}>
                  <span className="inline-block w-12 font-semibold">{r.method}</span>/api/v1/{r.path.replace(":id", "{id}")} <span className="font-sans text-slate-500">· {r.summary}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-500">
              Full reference for developers and tools such as Zapier, Make or Meta Muse:{" "}
              <a href="/api/v1/openapi.json" target="_blank" className="text-brand hover:underline">{origin}/api/v1/openapi.json</a>
            </p>
          </details>
        </section>
      </div>

      <section id="rotation" className="card mt-6 scroll-mt-6 p-5">
        <p className="eyebrow">New</p>
        <h2 className="font-semibold">Lead rotation</h2>
        <p className="mb-4 max-w-2xl text-xs text-slate-500">
          Fast replies win deals. If the agent who gets a new lead doesn&apos;t call, WhatsApp or email in time, Orqad AI CRM passes it on automatically, and tells both of them.
          Leads in the <Link href="/leads/pool" className="text-brand hover:underline">lead pool</Link> go to whoever takes them first.
        </p>
        {orgHasProduct(session.org, "engage") && (
          <div className="mb-5">
            <AiFirst on={rot?.aiFirst ?? false} minutes={rot?.aiMinutes ?? 30} rotationOn={rotation.enabled} agentName={await aiAgentName()} canEdit={manager} />
          </div>
        )}
        <RotationForm
          current={rotation}
          canEdit={manager}
          people={team.filter((m) => m.isActive).map((m) => ({ id: m.id, name: m.name, role: m.role }))}
        />
      </section>

      <section id="ai-assistant" className="card mt-6 scroll-mt-6 p-5">
        <p className="eyebrow">New</p>
        <h2 className="font-semibold">AI assistant</h2>
        <p className="mb-4 max-w-2xl text-xs text-slate-500">
          Chat with Nova, your AI sales teammate, using your own Claude, ChatGPT, Gemini, Kimi, DeepSeek or any other AI key. It answers questions about leads, listings and reports, and does the work for you:
          logs calls, books site visits, adds listings and more. Your team shares the company key, and anyone can use their own instead. Each person only sees what they can see in Orqad AI CRM.
        </p>
        <h3 className="mb-2 text-sm font-semibold">Company key</h3>
        {manager ? (
          <AiKeyForm scope="company" current={company && { ...pick(company), autoAct: company.autoAct }} isOwner={session.user.role === "owner"} />
        ) : (
          <p className="text-sm text-slate-600">
            {company ? <>Your company uses <b>{targetLabel(company)}</b> ({company.model}).</> : "Your company hasn't added a key yet. You can add your own below."}
          </p>
        )}
        <div className="mt-5 border-t border-line pt-5">
          <h3 className="text-sm font-semibold">Your own key</h3>
          <p className="mb-3 text-xs text-slate-500">Only you use it, instead of the company key. Remove it any time to go back.</p>
          <AiKeyForm scope="me" current={mine && pick(mine)} optional={manager || !!company} />
        </div>
      </section>

      <section id="ai-connector" className="card mt-6 scroll-mt-6 p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Connect outside AI apps (Orqad AI CRM MCP)</h2>
            <p className="max-w-2xl text-xs text-slate-500">
              Personal tokens work for AI apps (Claude, Cursor, Meta Muse) and for the Orqad AI CRM API, with your own access. Use Orqad AI CRM from any MCP-compatible assistant. Ask about your leads, tasks and reports in plain English, and let it log calls,
              book site visits and update statuses for you. It sees exactly what you can see in Orqad AI CRM.
            </p>
          </div>
        </div>
        <AiAssistant
          endpoint={`${origin}/api/mcp`}
          tokens={tokens.map((t) => ({ ...t, lastUsedAt: t.lastUsedAt?.toISOString() ?? null, createdAt: t.createdAt.toISOString() }))}
        />
      </section>
    </>
  );
}

/** The name the company gave its AI agent in Engage (Freya unless renamed). */
async function aiAgentName() {
  try {
    return (await engageSettings()).agentName?.trim() || "Freya";
  } catch {
    return "Freya";
  }
}
