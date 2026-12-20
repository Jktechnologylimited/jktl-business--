export const PUBLIC_REVIEWS_TAG = "jktl-public-reviews";

export const FEEDBACK_CATEGORIES = {
  WEBSITE_BUILDER: "Website builder",
  INVOICING: "Invoicing",
  PAYMENTS: "Payments",
  CUSTOMER_SUPPORT: "Customer support",
  DOMAINS: "Domains",
  EASE_OF_USE: "Ease of use",
  FEATURE_REQUEST: "Feature request",
  OTHER: "Other",
} as const;
export type FeedbackCategory = keyof typeof FEEDBACK_CATEGORIES;
export const IMPROVEMENT_STATUSES = {
  NEW: "New",
  UNDER_REVIEW: "Under review",
  PLANNED: "Planned",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
} as const;
export type ImprovementStatus = keyof typeof IMPROVEMENT_STATUSES;

/** Only fields that customers have consented to publish. */
export type PublicReview = {
  id: string;
  quote: string;
  rating: number;
  display_name: string;
  company: string;
  milestone: string;
};
