import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";
import { orgHasProduct } from "@/server/products";

/**
 * Leads belong to every product: CRM and Engage share one list and one pipeline.
 * The side panel a lead opens in is @panel.
 */
export default async function LeadsLayout({ children, panel }: { children: React.ReactNode; panel: React.ReactNode }) {
  const { user, org } = await requireUser();
  if (!user.isPlatformAdmin && !orgHasProduct(org, "crm") && !orgHasProduct(org, "engage")) redirect("/settings");
  return (
    <>
      {children}
      {panel}
    </>
  );
}
