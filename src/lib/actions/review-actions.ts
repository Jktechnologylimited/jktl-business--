"use server";
import { member, query, rate } from "@/lib/support/service";
import { requireAdminCapability } from "@/lib/admin-session";
import { can } from "@/lib/admin-permissions";
import { id, text, publicError } from "@/lib/support/model";
import { revalidateTag } from "next/cache";
import {
  PUBLIC_REVIEWS_TAG,
  FEEDBACK_CATEGORIES,
  IMPROVEMENT_STATUSES,
  type FeedbackCategory,
  type ImprovementStatus,
} from "@/lib/reviews/model";

export async function reviewHomeAction() {
  const s = await member(true);
  const eligibility = (
    await query(
      `SELECT p.published,(o.created_at<now()-interval '7 days') AS established,
       EXISTS(SELECT 1 FROM domain_orders d WHERE d.organization_id=$1 AND d.kind='REGISTER' AND d.status='ACTIVE' AND d.paid_at IS NOT NULL) AS domain,
       GREATEST((SELECT max(created_at)+interval '90 days' FROM business_reviews WHERE organization_id=$1 AND user_id=$2),
                (SELECT next_allowed_at FROM review_submission_windows WHERE organization_id=$1 AND user_id=$2)) AS next_submission_at,
       NOT EXISTS(SELECT 1 FROM review_prompt_state q WHERE q.organization_id=$1 AND q.user_id=$2 AND(q.last_prompted_at>now()-interval '45 days' OR q.dismissed_until>now())) AS prompt_due
       FROM business_profiles p JOIN organizations o ON o.id=p.organization_id WHERE p.organization_id=$1`,
      [s.organizationId, s.userId],
    )
  )[0];
  const submissionDue = !eligibility?.next_submission_at ||
    new Date(String(eligibility.next_submission_at)).getTime() <= Date.now();
  return {
    eligible: Boolean(eligibility && (eligibility.published || eligibility.domain || eligibility.established) && submissionDue && eligibility.prompt_due),
    submissionDue,
    nextSubmissionAt: eligibility?.next_submission_at || null,
    milestone: eligibility?.domain ? "domain" : eligibility?.published ? "website" : "customer",
    reviews: await query(
      "SELECT id,rating,quote,display_name,public_consent,status,category,improvement_status,created_at FROM business_reviews WHERE organization_id=$1 AND user_id=$2 ORDER BY created_at DESC",
      [s.organizationId, s.userId],
    ),
  };
}

async function reviewPromptActionCore(dismiss = false) {
  const s = await member(true);
  if (typeof dismiss !== "boolean") throw Error("Invalid feedback prompt action.");
  if (dismiss) {
    await query(
      `INSERT INTO review_prompt_state(organization_id,user_id,last_prompted_at,dismissed_until) VALUES($1,$2,now(),now()+interval '45 days')
       ON CONFLICT(organization_id,user_id) DO UPDATE SET dismissed_until=now()+interval '45 days'`,
      [s.organizationId, s.userId],
    );
    return { ok: true as const, claimed: false };
  }
  // The eligibility check and claim share one statement: simultaneous tabs cannot
  // both display an invitation, and a recent submission suppresses invitations.
  const rows = await query(
    `INSERT INTO review_prompt_state(organization_id,user_id,last_prompted_at)
     SELECT $1,$2,now() FROM business_profiles p JOIN organizations o ON o.id=p.organization_id
     WHERE p.organization_id=$1 AND(p.published OR o.created_at<now()-interval '7 days' OR EXISTS(SELECT 1 FROM domain_orders WHERE organization_id=$1 AND kind='REGISTER' AND status='ACTIVE' AND paid_at IS NOT NULL))
     AND NOT EXISTS(SELECT 1 FROM business_reviews WHERE organization_id=$1 AND user_id=$2 AND created_at>now()-interval '90 days')
     AND NOT EXISTS(SELECT 1 FROM review_submission_windows WHERE organization_id=$1 AND user_id=$2 AND next_allowed_at>now())
     ON CONFLICT(organization_id,user_id) DO UPDATE SET last_prompted_at=now()
     WHERE(review_prompt_state.last_prompted_at IS NULL OR review_prompt_state.last_prompted_at<=now()-interval '45 days')
     AND(review_prompt_state.dismissed_until IS NULL OR review_prompt_state.dismissed_until<=now()) RETURNING organization_id`,
    [s.organizationId, s.userId],
  );
  return { ok: true as const, claimed: rows.length > 0 };
}

async function submitBusinessReviewActionCore(input: {
  rating: number;
  quote: string;
  displayName: string;
  publicConsent: boolean;
  category?: FeedbackCategory | null;
}) {
  const s = await member(true);
  await rate("review:" + s.userId, 5);
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5 || typeof input.publicConsent !== "boolean")
    throw Error("Choose a rating and publication preference.");
  if (input.category != null && !Object.prototype.hasOwnProperty.call(FEEDBACK_CATEGORIES, input.category))
    throw Error("Choose a valid feedback category.");
  const quote = text(input.quote, 1500, 20), display = text(input.displayName, 100, 2);
  const rows = await query(
    `WITH guard AS(
       INSERT INTO review_submission_windows(organization_id,user_id,next_allowed_at) VALUES($1,$2,now()+interval '90 days')
       ON CONFLICT(organization_id,user_id) DO UPDATE SET next_allowed_at=excluded.next_allowed_at
       WHERE review_submission_windows.next_allowed_at<=now() RETURNING organization_id
     ),eligible AS(
       SELECT p.display_name,EXISTS(SELECT 1 FROM domain_orders WHERE organization_id=$1 AND kind='REGISTER' AND status='ACTIVE' AND paid_at IS NOT NULL) AS domain,p.published
       FROM business_profiles p CROSS JOIN guard WHERE p.organization_id=$1
       AND NOT EXISTS(SELECT 1 FROM business_reviews WHERE organization_id=$1 AND user_id=$2 AND created_at>now()-interval '90 days')
     ),inserted AS(
       INSERT INTO business_reviews(organization_id,user_id,rating,quote,display_name,company,public_consent,milestone,category)
       SELECT $1,$2,$3,$4,$5,display_name,$6,CASE WHEN domain THEN 'domain' WHEN published THEN 'website' ELSE 'customer' END,$7 FROM eligible RETURNING *
     ) INSERT INTO review_audit(review_id,actor_id,event) SELECT id,$2,'SUBMITTED' FROM inserted RETURNING id`,
    [s.organizationId, s.userId, input.rating, quote, display, input.publicConsent, input.category ?? null],
  );
  if (!rows.length)
    throw Error("Your feedback is already saved. You can submit more feedback after 90 days.");
  return { ok: true as const };
}

async function withdrawBusinessReviewActionCore(reviewId: string) {
  const s = await member(true);
  const rows = await query(
    `WITH changed AS(UPDATE business_reviews SET public_consent=false,status='WITHDRAWN' WHERE id=$1 AND organization_id=$2 AND user_id=$3 AND public_consent=true RETURNING *)
     INSERT INTO review_audit(review_id,actor_id,event) SELECT id,$3,'WITHDRAWN' FROM changed RETURNING id`,
    [id(reviewId), s.organizationId, s.userId],
  );
  if (!rows.length) throw Error("Review unavailable or public permission already withdrawn.");
  revalidateTag(PUBLIC_REVIEWS_TAG, { expire: 0 });
  return { ok: true as const };
}

export async function adminReviewsAction() {
  const a = await requireAdminCapability("publish_reviews");
  return await query(
    `SELECT r.id,r.quote,r.rating,r.display_name,r.company,r.public_consent,r.milestone,r.status,r.created_at,
       r.category,r.improvement_status,r.internal_notes,r.feedback_revision,r.feedback_updated_at,o.name AS business_name,
       (SELECT c.id FROM support_cases c WHERE c.organization_id=r.organization_id AND c.requester_id=r.user_id
        AND $2::boolean AND($3='owner' OR(c.sensitive=false AND(c.status='WAITING' AND c.assigned_to IS NULL OR c.assigned_to=$1)))
        ORDER BY c.updated_at DESC LIMIT 1) AS support_case_id
     FROM business_reviews r JOIN organizations o ON o.id=r.organization_id ORDER BY r.created_at DESC`,
    [a.id, can(a.role, "manage_support", a.permissions), a.role],
  );
}

export async function adminReviewTrendsAction() {
  await requireAdminCapability("publish_reviews");
  const [summary, ratings, categories, months] = await Promise.all([
    query("SELECT count(*)::int AS total,round(avg(rating),2) AS average,count(*) FILTER(WHERE improvement_status='NEW')::int AS new_count FROM business_reviews", []),
    query("SELECT rating,count(*)::int AS count FROM business_reviews GROUP BY rating ORDER BY rating", []),
    query("SELECT category,count(*)::int AS count,round(avg(rating),2) AS average FROM business_reviews GROUP BY category ORDER BY count(*) DESC,category", []),
    query("SELECT to_char(date_trunc('month',created_at AT TIME ZONE 'Africa/Lagos'),'YYYY-MM') AS month,count(*)::int AS count,round(avg(rating),2) AS average FROM business_reviews WHERE created_at>=date_trunc('month',now())-interval '11 months' GROUP BY 1 ORDER BY 1 DESC", []),
  ]);
  return { summary: summary[0], ratings, categories, months };
}

async function updateFeedbackActionCore(reviewId: string, input: {
  improvementStatus: ImprovementStatus;
  internalNotes: string;
  revision: number;
}) {
  const a = await requireAdminCapability("publish_reviews");
  if (!Object.prototype.hasOwnProperty.call(IMPROVEMENT_STATUSES, input.improvementStatus) || !Number.isInteger(input.revision) || input.revision < 0)
    throw Error("Invalid feedback status or revision.");
  const notes = text(input.internalNotes, 5000, 0);
  const rows = await query(
    `WITH changed AS(UPDATE business_reviews SET improvement_status=$2,internal_notes=$3,feedback_revision=feedback_revision+1,feedback_updated_at=now()
       WHERE id=$1 AND feedback_revision=$4 RETURNING id)
     INSERT INTO review_audit(review_id,actor_id,event) SELECT id,$5,'FEEDBACK_TRIAGED' FROM changed RETURNING id`,
    [id(reviewId), input.improvementStatus, notes, input.revision, a.id],
  );
  if (!rows.length) throw Error("Review changed since you opened it. Refresh and try again.");
  return { ok: true as const };
}

async function moderateReviewActionCore(reviewId: string, publish: boolean) {
  const a = await requireAdminCapability("publish_reviews");
  if (typeof publish !== "boolean") throw Error("Invalid moderation action.");
  const rows = await query(
    `WITH changed AS(UPDATE business_reviews SET status=CASE WHEN $2 THEN 'PUBLISHED' ELSE 'REJECTED' END,moderated_by=$3,moderated_at=now()
       WHERE id=$1 AND status<>'WITHDRAWN' AND(NOT $2 OR public_consent=true) RETURNING *)
     INSERT INTO review_audit(review_id,actor_id,event) SELECT id,$3,CASE WHEN $2 THEN 'PUBLISHED' ELSE 'REJECTED' END FROM changed RETURNING id`,
    [id(reviewId), publish, a.id],
  );
  if (!rows.length) throw Error("Publication requires current customer consent. Withdrawn reviews cannot be republished.");
  revalidateTag(PUBLIC_REVIEWS_TAG, { expire: 0 });
  return { ok: true as const };
}

export async function reviewPromptAction(...args: Parameters<typeof reviewPromptActionCore>) {
  try { return await reviewPromptActionCore(...args); }
  catch (error) { return { ok: false as const, error: publicError(error) }; }
}
export async function submitBusinessReviewAction(...args: Parameters<typeof submitBusinessReviewActionCore>) {
  try { return await submitBusinessReviewActionCore(...args); }
  catch (error) { return { ok: false as const, error: publicError(error) }; }
}
export async function withdrawBusinessReviewAction(...args: Parameters<typeof withdrawBusinessReviewActionCore>) {
  try { return await withdrawBusinessReviewActionCore(...args); }
  catch (error) { return { ok: false as const, error: publicError(error) }; }
}
export async function updateFeedbackAction(...args: Parameters<typeof updateFeedbackActionCore>) {
  try { return await updateFeedbackActionCore(...args); }
  catch (error) { return { ok: false as const, error: publicError(error) }; }
}
export async function moderateReviewAction(...args: Parameters<typeof moderateReviewActionCore>) {
  try { return await moderateReviewActionCore(...args); }
  catch (error) { return { ok: false as const, error: publicError(error) }; }
}
