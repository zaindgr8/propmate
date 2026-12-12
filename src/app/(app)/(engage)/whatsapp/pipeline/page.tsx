import { redirect } from "next/navigation";

/** The Engage pipeline is now the shared Pipeline: every lead, from chats to portals, on one board. */
export default function EngagePipeline() {
  redirect("/leads/pipeline");
}
