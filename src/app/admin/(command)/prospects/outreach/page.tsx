import { SalesWorkspace } from "@/components/sales-engine/workspace";
import { guardAdminPage } from "@/lib/admin-page-guard";

export const dynamic = "force-dynamic";
export default async function FounderOutreachPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await guardAdminPage("view_sales_workspace");
  const raw = await searchParams;
  const params = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, typeof value === "string" ? value : ""]));
  return <SalesWorkspace actor={actor} params={params} queueOnly/>;
}
