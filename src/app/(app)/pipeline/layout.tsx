import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";
import { orgHasProduct } from "@/server/products";

/** The pipeline is shared by CRM and Engage: one board of every lead. A lead opens in the side panel (@panel). */
export default async function PipelineLayout({ children, panel }: { children: React.ReactNode; panel: React.ReactNode }) {
  const { user, org } = await requireUser();
  if (!user.isPlatformAdmin && !orgHasProduct(org, "crm") && !orgHasProduct(org, "engage")) redirect("/settings");
  return (
    <>
      {children}
      {panel}
    </>
  );
}
