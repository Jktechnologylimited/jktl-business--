import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/admin-session";
import { adminLandingPath } from "@/lib/admin-permissions";
export const dynamic = "force-dynamic";
/** Retired workspace: saved links return to a permitted home without a chart. */
export default async function RetiredTeamStructurePage() {
  const actor = await getAdminSession();
  if (!actor) redirect("/admin/login");
  redirect(adminLandingPath(actor.role, actor.permissions));
}
