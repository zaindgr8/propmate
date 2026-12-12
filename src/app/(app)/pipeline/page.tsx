import { redirect } from "next/navigation";

/** The pipeline now lives under Leads (List | Pipeline). */
export default async function OldPipeline({ searchParams }: PageProps<"/pipeline">) {
  const sp = await searchParams;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") p.set(k, v);
  const s = p.toString();
  redirect(s ? `/leads/pipeline?${s}` : "/leads/pipeline");
}
