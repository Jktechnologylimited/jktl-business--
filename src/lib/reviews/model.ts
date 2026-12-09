export const PUBLIC_REVIEWS_TAG = "jktl-public-reviews";

/** Only fields that customers have consented to publish. */
export type PublicReview = {
  id: string;
  quote: string;
  rating: number;
  display_name: string;
  company: string;
  milestone: string;
};
