import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { inTeam } from "@/server/team";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { loadAiConfig } from "@/server/ai/agent";
import { PageHeader } from "@/components/ui";
import { Importer } from "./importer";

export const metadata: Metadata = { title: "Import leads" };

export default async function ImportLeadsPage() {
  const session = await requireUser();
  const manager = canManage(session.user.role);
  const [ai, agents] = await Promise.all([
    loadAiConfig(session.org.id, session.user.id).catch(() => null),
    manager
      ? db
          .select({ id: schema.users.id, name: schema.users.name })
          .from(schema.users)
          .where(and(eq(schema.users.orgId, session.org.id), eq(schema.users.isActive, true), inTeam(session, schema.users.id)))
          .orderBy(schema.users.name)
      : Promise.resolve([]),
  ]);

  return (
    <>
      <Link href="/leads" className="text-sm text-slate-500 hover:text-ink">← Leads</Link>
      <div className="mt-4">
        <PageHeader
          title="Import leads"
          subtitle="Upload a CSV or Excel file, paste from a spreadsheet, or link a Google Sheet. Columns are matched for you and you check everything before it's saved."
        />
      </div>
      <Importer aiReady={!!ai} manager={manager} agents={agents} currency={session.org.currency} meId={session.user.id} />
    </>
  );
}
