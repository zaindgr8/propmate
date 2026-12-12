import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";
import { orgHasProduct } from "@/server/products";

/** One team for every product: people, targets and attendance here; how chats are shared out next door. */
export default async function TeamLayout({ children }: { children: React.ReactNode }) {
  const { user, org } = await requireUser();
  if (!user.isPlatformAdmin && !orgHasProduct(org, "crm") && !orgHasProduct(org, "engage")) redirect("/settings");
  return children;
}
