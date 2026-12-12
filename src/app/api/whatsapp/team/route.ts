import { NextResponse } from "next/server";
import { currentUser } from "@/engage/lib/auth/current";
import { listAgents } from "@/engage/lib/whatsapp/team";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await listAgents());
}

// Add a teammate who can sign in and work the WhatsApp inbox. Owners and admins only.
export async function POST() {
  const me = await currentUser();
  if (!me || (me.role !== "owner" && me.role !== "admin")) return NextResponse.json({ error: "Only owners and admins can add teammates." }, { status: 403 });
  // People are added once, in the CRM team (which counts seats); they then sign in to Engage with the same login.
  return NextResponse.json({ error: "Add teammates in Settings → Team. One team covers CRM and Engage, within your plan's seats." }, { status: 410 });
}
