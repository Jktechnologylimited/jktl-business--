import "server-only";
import { unstable_cache } from "next/cache";
import { getSql } from "@/lib/db/client";
import { PUBLIC_REVIEWS_TAG, type PublicReview } from "./model";

/** Public feedback only. Never put preview tokens, draft data or sessions here. */
export const publicReviews = unstable_cache(
  async (): Promise<PublicReview[]> => {
    const rows = await getSql().query(
      `SELECT id,quote,rating,display_name,company,milestone
       FROM business_reviews WHERE status='PUBLISHED' AND public_consent=true
       ORDER BY moderated_at DESC,id LIMIT 12`,
      [],
    );
    return rows.map((row) => ({
      id: row.id,
      quote: row.quote,
      rating: Number(row.rating),
      display_name: row.display_name,
      company: row.company,
      milestone: row.milestone,
    }));
  },
  ["public-reviews-v1", process.env.VERCEL_ENV || "local"],
  { revalidate: 60, tags: [PUBLIC_REVIEWS_TAG] },
);
