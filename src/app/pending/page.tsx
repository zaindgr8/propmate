import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, orgHasAccess } from "@/server/auth";
import { companyPlan } from "@/server/packages";
import { Logo } from "@/components/logo";
import { formatPhone } from "@/lib/labels";
import { logoutAction } from "@/app/(app)/actions";

export const metadata: Metadata = { title: "Waiting for access", robots: { index: false } };

export default async function PendingPage() {
  const session = await getCurrentUser();
  if (!session) redirect("/login");
  if (orgHasAccess(session.org) || session.user.isPlatformAdmin) redirect("/dashboard");

  const { org } = session;
  const reason = org.status === "rejected" ? (await companyPlan(org.id))?.rejectReason : null;
  const expired = org.status === "active" && org.accessUntil && org.accessUntil <= new Date();
  const [title, body] =
    org.status === "rejected"
      ? ["We couldn't approve your request", `${reason ?? "We're not able to approve your workspace at the moment."} If you think this is a mistake, write to management@devmatesolutions.com.`]
      : org.status === "suspended"
      ? ["Your access is paused", "Your Orqad AI CRM workspace is paused. Contact the Orqad AI team to turn it back on. Your data is safe."]
      : expired
        ? ["Your plan has ended", "Your Orqad AI CRM plan has ended. Renew with Devmate Solutions and your team can sign in again straight away. Your data is safe."]
        : ["Thanks, your request is in", `We review every new workspace. Devmate Solutions will call you${session.user.phone ? ` on ${formatPhone(session.user.phone)}` : ""} to confirm your plan, usually within one working day. Once approved, you sign in here as usual.`];

  return (
    <main className="checker grid min-h-screen place-items-center bg-ink p-6 text-white">
      <div className="w-full max-w-md text-center">
        <div className="flex justify-center">
          <Logo light size={32} />
        </div>
        <div className="mt-10 rounded-2xl bg-white p-8 text-left text-ink">
          <span className="inline-flex items-center gap-2 rounded-full bg-sand px-3 py-1 text-xs font-semibold">
            <span className={`h-2 w-2 rounded-full ${org.status === "pending" ? "bg-coral" : "bg-slate-400"}`} />
            {org.name}
          </span>
          <h1 className="mt-4 text-2xl font-bold">{title}</h1>
          <p className="mt-2 text-sm text-slate-600">{body}</p>
          <p className="mt-6 text-sm text-slate-600">
            Signed in as <span className="font-medium text-ink">{session.user.email}</span>
          </p>
          <div className="mt-6 flex gap-2">
            <Link href="/pending" className="btn-primary flex-1">Check again</Link>
            <form action={logoutAction} className="flex-1">
              <button className="btn-secondary w-full">Sign out</button>
            </form>
          </div>
        </div>
      </div>
    </main>
  );
}
