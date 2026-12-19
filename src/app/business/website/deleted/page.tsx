import { RecentlyDeletedWebsites } from "@/components/websites/lifecycle-settings";
import { recentlyDeletedWebsites } from "@/lib/websites/lifecycle";

export const dynamic = "force-dynamic";
export default async function DeletedWebsitesPage() {
  return <RecentlyDeletedWebsites websites={await recentlyDeletedWebsites()} />;
}
