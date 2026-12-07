export const OUTREACH_STATUSES = [
  ["preparing", "Preparing"], ["awaiting_review", "Awaiting Review"],
  ["ready", "Ready for Outreach"], ["contacted", "Contacted"],
  ["interested", "Interested"], ["payment_pending", "Payment Pending"],
  ["converted", "Converted"], ["declined", "Declined"],
] as const;
export type OutreachStatus = typeof OUTREACH_STATUSES[number][0];
export type SalesAccess = { actorId: string; founder: boolean; review: boolean };
export type OutreachFields = {
  outreach_status: OutreachStatus; prepared_by: string; prepared_name: string;
  assigned_name: string | null; reviewer_name: string | null;
  prepared_message: string; prepared_kind: import("./model").MessageKind;
  content_version: number; reviewed_content_version: number | null;
  reviewed_at: string | null; reviewed_by: string | null; review_note: string;
  priority: "low" | "normal" | "high";
  attempt_id: string | null; attempt_state: string | null; attempt_actor: string | null;
  attempt_until: string | null;
};
