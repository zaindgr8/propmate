import { notFound } from "next/navigation";
import { LeadView } from "../../../[id]/page";
import { LeadPanel } from "./lead-panel";

/** Clicking a lead in the list or on the board opens it here, beside the list; a reload or the Full page button opens its own page. */
export default async function LeadInPanel({ params, searchParams }: PageProps<"/leads/view/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return (
    <LeadPanel id={id}>
      <LeadView id={id} sp={await searchParams} inPanel />
    </LeadPanel>
  );
}
