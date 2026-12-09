import { redirect } from "next/navigation";
import { guardAdminPage } from "@/lib/admin-page-guard";
export const dynamic = "force-dynamic";
/** Old bookmarks lead to the active workspace without reading archived leads. */
export default async function Page() {
  await guardAdminPage("manage_client_websites");
  redirect("/admin/client-websites");
}
