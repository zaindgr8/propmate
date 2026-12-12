import { redirect } from "next/navigation";

/** Loaded directly (a reload, a new tab), a pipeline card opens the lead's own page. */
export default async function ViewFromPipeline({ params }: PageProps<"/pipeline/view/[id]">) {
  redirect(`/leads/${(await params).id}`);
}
