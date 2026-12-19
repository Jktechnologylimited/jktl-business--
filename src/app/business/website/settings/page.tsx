import { WebsiteLifecycleSettings } from "@/components/websites/lifecycle-settings";
import { websiteLifecycleInfo } from "@/lib/websites/lifecycle";

export const dynamic = "force-dynamic";
export default async function WebsiteSettingsPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const { site } = await searchParams;
  const website = await websiteLifecycleInfo(site || "primary");
  return <WebsiteLifecycleSettings website={website} />;
}
