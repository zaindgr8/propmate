import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";
import { orgHasProduct } from "@/server/products";

/** Shared by every product: one place for the company, whichever products it has. */
export default async function SharedLayout({ children }: { children: React.ReactNode }) {
  const { user, org } = await requireUser();
  if (!user.isPlatformAdmin && !orgHasProduct(org, "crm") && !orgHasProduct(org, "engage")) redirect("/settings");
  return children;
}
