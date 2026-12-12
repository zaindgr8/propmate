import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { inTeam } from "@/server/team";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { PageHeader } from "@/components/ui";
import { NewLeadForm } from "./new-lead-form";

export const metadata: Metadata = { title: "Add lead" };

export default async function NewLeadPage() {
  const session = await requireUser();
  const agents = canManage(session.user.role)
    ? await db
        .select({ id: schema.users.id, name: schema.users.name })
        .from(schema.users)
        .where(and(eq(schema.users.orgId, session.org.id), inTeam(session, schema.users.id)))
        .orderBy(schema.users.name)
    : [];

  return (
    <>
      <PageHeader
        title="Add lead"
        subtitle="If the phone or email already belongs to an open lead, the enquiry is added to that lead instead."
        actions={<Link href="/leads/import" className="btn-secondary">Import from a spreadsheet</Link>}
      />
      <NewLeadForm agents={agents} currency={session.org.currency} />
    </>
  );
}
