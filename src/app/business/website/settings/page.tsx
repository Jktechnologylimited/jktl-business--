import { WebsiteLifecycleSettings } from "@/components/websites/lifecycle-settings";
import { websiteLifecycleInfo } from "@/lib/websites/lifecycle";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export default async function WebsiteSettingsPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const { site } = await searchParams;
  let website;
  try {
    website = await websiteLifecycleInfo(site || "primary");
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "Not signed in.") redirect("/login");
      if (error.message.startsWith("Only the business owner")) redirect("/business/website");
      if (error.message === "Website not found." || error.message === "Choose a valid website.") notFound();
    }
    throw error;
  }
  return <WebsiteLifecycleSettings website={website} />;
}
