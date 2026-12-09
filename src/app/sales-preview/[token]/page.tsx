import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicDemo } from "@/lib/sales/service";
import { SharedWebsitePreview } from "@/components/client-websites/shared-preview";
import { publicReviews } from "@/lib/reviews/public";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Independent JKTL demonstration", robots: { index: false, follow: false, noarchive: true }, referrer: "no-referrer" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const data = await publicDemo((await params).token);
  if (!data) notFound();
  const reviews = await publicReviews().catch(() => []);
  return <main><aside className="sticky top-0 z-40 border-b border-border bg-paper px-5 py-3 text-center text-sm leading-6"><strong>Independent JKTL demonstration.</strong> This is not the business’s official website. Content and photographs require approval. Bookings, payments and enquiries are disabled.</aside><SharedWebsitePreview {...data} reviews={reviews.slice(0, 3)} /></main>;
}
