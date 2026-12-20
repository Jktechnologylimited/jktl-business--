import { guardAdminPage } from "@/lib/admin-page-guard";
import { adminReviewsAction, adminReviewTrendsAction } from "@/lib/actions/review-actions";
import { ReviewManager } from "@/components/support/review-manager";
export const dynamic = "force-dynamic";
export default async function Page() {
  await guardAdminPage("publish_reviews");
  const [initial, initialTrends] = await Promise.all([adminReviewsAction(), adminReviewTrendsAction()]);
  return <ReviewManager initial={initial} initialTrends={initialTrends} />;
}
