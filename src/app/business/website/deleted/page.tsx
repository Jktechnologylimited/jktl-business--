import { RecentlyDeletedWebsites } from "@/components/websites/lifecycle-settings";
import { recentlyDeletedWebsites } from "@/lib/websites/lifecycle";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export default async function DeletedWebsitesPage() {
  let websites;
  try {
    websites = await recentlyDeletedWebsites();
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "Not signed in.") redirect("/login");
      if (error.message.startsWith("Only the business owner")) redirect("/business/website");
    }
    throw error;
  }
  return <RecentlyDeletedWebsites websites={websites} />;
}
