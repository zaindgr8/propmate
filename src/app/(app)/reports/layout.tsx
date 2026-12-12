import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";
import { orgHasProduct } from "@/server/products";

/** Analytics belong to every product: sales and leads here, chats and the AI agent next door. */
export default async function AnalyticsLayout({ children }: { children: React.ReactNode }) {
  const { user, org } = await requireUser();
  if (!user.isPlatformAdmin && !orgHasProduct(org, "crm") && !orgHasProduct(org, "engage")) redirect("/settings");
  return children;
}
