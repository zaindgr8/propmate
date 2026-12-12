import { NextResponse } from "next/server";
import { fail, requireManager, sameOrigin } from "@/engage/lib/tenant/api";
import { listInvites, revokeInvite } from "@/engage/lib/tenant/invites";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await requireManager();
  if ("response" in g) return g.response;
  return NextResponse.json(await listInvites(g.user.workspace));
}

export async function POST(req: Request) {
  const g = await requireManager();
  if ("response" in g) return g.response;
  if (!sameOrigin(req)) return fail("Bad origin", 403);
  // One team for CRM and Engage: people are added in Settings → Team, which counts the plan's seats.
  return fail("Add teammates in Settings → Team. One team covers CRM and Engage, within your plan's seats.", 410);
}

export async function DELETE(req: Request) {
  const g = await requireManager();
  if ("response" in g) return g.response;
  if (!sameOrigin(req)) return fail("Bad origin", 403);
  const id = new URL(req.url).searchParams.get("id");
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) return fail("Missing invite.");
  await revokeInvite(g.user.workspace, id);
  return NextResponse.json({ ok: true });
}
