import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicPreview } from "@/lib/client-websites/service";
import { SharedWebsitePreview } from "@/components/client-websites/shared-preview";
import { publicReviews } from "@/lib/reviews/public";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Private website preview | JKTL",
  robots: { index: false, follow: false, noarchive: true },
  referrer: "no-referrer",
};
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const data = await publicPreview((await params).token);
  if (!data) notFound();
  const reviews = await publicReviews().catch(() => []);
  return (
    <main>
      <SharedWebsitePreview {...data} reviews={reviews.slice(0, 3)} />
    </main>
  );
}
