import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { NotificationBell } from "@/components/notification-bell";
import { CheckIn } from "@/components/check-in";
import { nowMs } from "@/lib/labels";
import { canManage, requireUser } from "@/server/auth";
import { Logo } from "@/components/logo";
import { Initials } from "@/components/ui";
import { Icon } from "@/components/icons";
import { logoutAction } from "./actions";
import { AssistantLauncher } from "@/components/assistant/launcher";
import { runRotation } from "@/server/leads/rotation";
import { CommandMenu } from "@/components/command-menu";
import { NavProgress } from "@/components/nav-progress";
import { WarmPages } from "@/components/warm-pages";
import { ProductNav, type CrmSection } from "@/components/product-nav";
import { LIVE_PRODUCTS, orgHasProduct, orgProducts, PRODUCTS } from "@/server/products";
import { engageAccess } from "@/engage/lib/auth/current";

// The sidebar, grouped by what agents do: the day's work, selling, stock,
// results, and running the company.
const NAV_SECTIONS = [
  { title: null, items: [{ href: "/dashboard", label: "Dashboard", icon: "dashboard" }] },
  {
    title: "Sales",
    items: [
      { href: "/leads", label: "Leads", icon: "leads" },
      { href: "/pipeline", label: "Pipeline", icon: "kanban" },
      { href: "/deals", label: "Deals", icon: "wallet" },
      { href: "/tasks", label: "Tasks", icon: "tasks" },
      { href: "/calendar", label: "Calendar", icon: "calendar" },
    ],
  },
  {
    title: "Properties",
    items: [
      { href: "/listings", label: "Listings", icon: "building" },
      { href: "/offplan", label: "Off-plan", icon: "globe" },
      { href: "/projects", label: "Projects", icon: "layers" },
    ],
  },
  {
    title: "Insights",
    items: [
      { href: "/reports", label: "Reports", icon: "chart" },
      { href: "/assistant", label: "AI assistant", icon: "sparkles" },
    ],
  },
] as const;

// CRM's Admin pages: the sidebar shows them in the CRM Admin section (components/product-nav.tsx); here they're for search.
const ADMIN_PAGES = [
  { href: "/start", label: "Get started", icon: "sparkles" },
  { href: "/team", label: "Team", icon: "target" },
  { href: "/integrations", label: "Integrations", icon: "zap" },
  { href: "/billing", label: "Billing", icon: "wallet" },
  { href: "/settings", label: "Settings", icon: "settings" },
] as const;

// The pages agents move between all day, fetched ahead so they open at once.
const WARM = ["/leads", "/dashboard", "/deals", "/tasks", "/calendar", "/listings", "/projects"];

// Orqad AI Email's menu.
const EMAIL_NAV = [
  {
    title: "Email",
    items: [
      { href: "/email", label: "Campaigns", icon: "inbox" },
      { href: "/email/review", label: "Waiting for you", icon: "check" },
    ],
  },
  {
    title: "Set up",
    items: [
      { href: "/email/mailboxes", label: "Mailboxes", icon: "zap" },
      { href: "/email/do-not-contact", label: "Do not contact", icon: "shield" },
    ],
  },
] as const;

// Orqad AI SEO's menu (each project has its own tabs inside the page).
const SEO_NAV = [
  {
    title: "SEO",
    items: [
      { href: "/seo", label: "Projects", icon: "globe" },
      { href: "/seo/keywords", label: "Keyword research", icon: "target" },
      { href: "/seo/usage", label: "Data allowance", icon: "chart" },
    ],
  },
] as const;

// The signed-in app is private: never in search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

const DUBAI = 4 * 3_600_000;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, org } = await requireUser();
  // Lead rotation runs while anyone in the company is using the app (at most once a
  // minute, after the page is sent). /api/cron/rotation covers quiet hours.
  after(() => runRotation(db, org.id).catch((e) => console.error("rotation", e)));
  const today = new Date(nowMs() + DUBAI).toISOString().slice(0, 10);
  // Engage (WhatsApp, Instagram, AI calls) shares this sign-in; its data lives in its own Supabase project.
  const hasEngage = orgHasProduct(org, "engage") || user.isPlatformAdmin;
  // Both lookups at once: the database and Engage are each a network round trip away.
  const [[attendance], engage] = await Promise.all([
    db
      .select({ checkInAt: schema.attendance.checkInAt, checkOutAt: schema.attendance.checkOutAt })
      .from(schema.attendance)
      .where(and(eq(schema.attendance.userId, user.id), eq(schema.attendance.workDate, today)))
      .limit(1),
    hasEngage
      ? engageAccess().catch((e) => ({ error: e instanceof Error && !/not configured/i.test(e.message) ? e.message : "Engage isn't connected on this server yet." }))
      : null,
  ]);
  // The company's products in the switcher; platform admins can look at every product, switched on or not.
  const products = LIVE_PRODUCTS.filter((k) => orgHasProduct(org, k) || user.isPlatformAdmin).map((k) => ({ key: k, label: PRODUCTS[k].label, home: PRODUCTS[k].home }));

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Suspense><NavProgress /></Suspense>
      <WarmPages pages={orgHasProduct(org, "crm") ? WARM : []} />
      <aside className="relative z-30 flex shrink-0 flex-col bg-ink md:sticky md:top-0 md:h-screen md:w-60">
        <div className="flex items-center justify-between gap-3 px-4 py-4 md:block">
          <div className="flex items-center justify-between gap-2">
            <Link href={PRODUCTS[orgProducts(org)[0] ?? "crm"].home} aria-label="Orqad AI home">
              <Logo light size={30} />
            </Link>
            <NotificationBell />
          </div>
          {/* The one action agents need most, always one tap away */}
          {orgHasProduct(org, "crm") && (
            <Link href="/leads/new" className="btn h-9 rounded-full bg-coral px-3 text-ink hover:bg-[#ff6a47] md:mt-5 md:w-full">
              <Icon name="plus" /> <span>Add lead</span>
            </Link>
          )}
        </div>
        <CommandMenu
          crm={orgHasProduct(org, "crm") || user.isPlatformAdmin}
          pages={[
            ...(orgHasProduct(org, "crm") || user.isPlatformAdmin ? [...NAV_SECTIONS.flatMap((s) => [...s.items]), ...ADMIN_PAGES] : [{ href: "/settings", label: "Settings", icon: "settings" as const }]),
            ...(hasEngage ? [{ href: "/engage", label: "Engage", icon: "chat" as const }, { href: "/whatsapp", label: "WhatsApp inbox", icon: "chat" as const }, { href: "/calls", label: "AI calls", icon: "phone" as const }] : []),
          ]}
        />
        <ProductNav
          products={products}
          crm={orgHasProduct(org, "crm") || user.isPlatformAdmin ? (NAV_SECTIONS as unknown as CrmSection[]) : null}
          engage={engage && "user" in engage ? engage.user : null}
          engageError={engage && "error" in engage ? engage.error : null}
          email={orgHasProduct(org, "email") || user.isPlatformAdmin ? (EMAIL_NAV as unknown as CrmSection[]) : null}
          seo={orgHasProduct(org, "seo") || user.isPlatformAdmin ? (SEO_NAV as unknown as CrmSection[]) : null}
          isPlatformAdmin={user.isPlatformAdmin}
          showStart={canManage(user.role) || user.isPlatformAdmin}
        />
        <div className="hidden border-t border-white/10 p-4 md:block">
          <div className="mb-3">
            <CheckIn checkInAt={attendance?.checkInAt.toISOString() ?? null} checkOutAt={attendance?.checkOutAt?.toISOString() ?? null} />
          </div>
          <div className="flex items-center gap-3">
            <Initials name={user.name} />
            <Link href="/profile" className="min-w-0 hover:opacity-80" title="Your agent profile">
              <p className="truncate text-sm font-medium text-white">{user.name}</p>
              <p className="text-xs capitalize text-white/50">{user.role} · My profile</p>
            </Link>
          </div>
          <form action={logoutAction} className="mt-3">
            <button className="text-xs text-white/50 hover:text-white">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
        {children}
        <div className="mx-auto mt-10 max-w-xs md:hidden">
          <div className="rounded-lg bg-ink p-2">
            <CheckIn checkInAt={attendance?.checkInAt.toISOString() ?? null} checkOutAt={attendance?.checkOutAt?.toISOString() ?? null} />
          </div>
        </div>
        <form action={logoutAction} className="mt-4 text-center md:hidden">
          <button className="text-xs text-slate-500 underline">Sign out</button>
        </form>
        <div className="h-16" aria-hidden />
      </main>
      <AssistantLauncher />
    </div>
  );
}
