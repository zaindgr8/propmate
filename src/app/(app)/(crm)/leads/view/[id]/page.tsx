import { redirect } from "next/navigation";

/** /leads/view/… opens a lead in the side panel from the list; loaded directly (a reload, a new tab), it's the lead's own page. */
export default async function ViewLead({ params }: PageProps<"/leads/view/[id]">) {
  redirect(`/leads/${(await params).id}`);
}
