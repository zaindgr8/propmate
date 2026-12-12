import { notFound } from "next/navigation";
import { LeadView } from "@/app/(app)/(crm)/leads/[id]/page";
import { LeadPanel } from "@/app/(app)/(crm)/leads/@panel/(.)view/[id]/lead-panel";

/** A card clicked on the pipeline opens the lead beside the board. */
export default async function PipelineLeadPanel({ params, searchParams }: PageProps<"/pipeline/view/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return (
    <LeadPanel id={id}>
      <LeadView id={id} sp={await searchParams} inPanel />
    </LeadPanel>
  );
}
