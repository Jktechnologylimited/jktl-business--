"use client";
import Link from "next/link";
import { useState } from "react";
import {
  adminReviewsAction,
  adminReviewTrendsAction,
  moderateReviewAction,
  updateFeedbackAction,
} from "@/lib/actions/review-actions";
import { FEEDBACK_CATEGORIES, IMPROVEMENT_STATUSES, type FeedbackCategory, type ImprovementStatus } from "@/lib/reviews/model";

type Row = Record<string, unknown>;
type Trends = Awaited<ReturnType<typeof adminReviewTrendsAction>>;
const moderationLabels: Record<string, string> = { PENDING: "Awaiting publication review", PUBLISHED: "Published", REJECTED: "Kept private", WITHDRAWN: "Permission withdrawn" };
const field = "mt-2 w-full rounded-xl border border-border-strong bg-paper p-3 text-sm";
function category(value: unknown) { return FEEDBACK_CATEGORIES[value as FeedbackCategory] || "Uncategorized"; }

function FeedbackAdminRow({ row, busy, run }: { row: Row; busy: boolean; run: (action: () => Promise<{ok: boolean; error?: string}>, success: string) => Promise<void> }) {
  const [improvementStatus, setStatus] = useState((row.improvement_status || "NEW") as ImprovementStatus);
  const [internalNotes, setNotes] = useState(String(row.internal_notes || ""));
  return <article className="space-y-4 rounded-2xl border border-border bg-paper p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-semibold">{String(row.display_name)} · {String(row.business_name || row.company)}</h2><p className="mt-1 text-xs leading-6 text-ink-muted">{new Date(String(row.created_at)).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })} · {category(row.category)}</p></div>
      <span className="rounded-lg bg-surface px-3 py-2 text-sm font-semibold">{String(row.rating)} / 5</span>
    </div>
    <blockquote className="whitespace-pre-wrap text-base leading-8">{String(row.quote)}</blockquote>
    <form className="space-y-3 border-t border-border pt-4" onSubmit={event => {
      event.preventDefault();
      void run(() => updateFeedbackAction(String(row.id), { improvementStatus, internalNotes, revision: Number(row.feedback_revision) }), "Feedback status and private notes saved.");
    }}>
      <h3 className="font-semibold">Product improvement</h3>
      <label className="block text-sm">Improvement status<select disabled={busy} className={field} value={improvementStatus} onChange={event => setStatus(event.target.value as ImprovementStatus)}>{Object.entries(IMPROVEMENT_STATUSES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="block text-sm">Internal notes <span className="text-ink-muted">(administrators only)</span><textarea disabled={busy} className={field + " min-h-24"} maxLength={5000} value={internalNotes} onChange={event => setNotes(event.target.value)} /></label>
      <div className="flex flex-wrap items-center gap-3"><button disabled={busy} type="submit" className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm text-on-primary disabled:opacity-50">Save improvement status & notes</button>{Boolean(row.support_case_id) && <Link className="min-h-11 py-3 text-sm text-primary underline" href={`/admin/support?case=${encodeURIComponent(String(row.support_case_id))}`}>Respond in support conversation</Link>}</div>
      {!row.support_case_id && <p className="text-xs leading-6 text-ink-muted">Use an existing customer support conversation when one is available to your role. Feedback does not send a message or email automatically.</p>}
    </form>
    <div className="space-y-3 border-t border-border pt-4">
      <h3 className="font-semibold">Public testimonial moderation</h3>
      <p className="text-xs leading-6 text-ink-muted">Public-use permission: {row.public_consent ? "Granted" : "Not granted"} · Moderation: {moderationLabels[String(row.status)] || String(row.status)}</p>
      <div className="flex flex-wrap gap-3"><button type="button" disabled={busy || !row.public_consent || row.status === "WITHDRAWN" || row.status === "PUBLISHED"} className="min-h-11 rounded-xl border border-border-strong px-4 py-2 text-sm disabled:opacity-50" onClick={() => void run(() => moderateReviewAction(String(row.id), true), "Publication moderation saved.")}>Publish exact review</button><button type="button" disabled={busy || row.status === "WITHDRAWN" || row.status === "REJECTED"} className="min-h-11 rounded-xl border border-border-strong px-4 py-2 text-sm disabled:opacity-50" onClick={() => void run(() => moderateReviewAction(String(row.id), false), "Review kept private.")}>Keep private / unpublish</button></div>
    </div>
  </article>;
}

export function ReviewManager({ initial, initialTrends }: { initial: Row[]; initialTrends: Trends }) {
  const [rows, setRows] = useState(initial);
  const [trends, setTrends] = useState(initialTrends);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState("");
  const [feedbackCategory, setCategory] = useState("");
  const [status, setStatus] = useState("");
  async function refresh() {
    const [nextRows, nextTrends] = await Promise.all([adminReviewsAction(), adminReviewTrendsAction()]);
    setRows(nextRows); setTrends(nextTrends);
  }
  async function run(action: () => Promise<{ok: boolean; error?: string}>, success: string) {
    setBusy(true); setMessage(""); setError("");
    try {
      const result = await action();
      if (!result.ok) throw Error(result.error || "Could not save feedback.");
      await refresh(); setMessage(success);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save feedback."); }
    finally { setBusy(false); }
  }
  const filtered = rows.filter(row => (!rating || String(row.rating) === rating) && (!feedbackCategory || (feedbackCategory === "UNCATEGORIZED" ? !row.category : row.category === feedbackCategory)) && (!status || row.improvement_status === status));
  return <section className="space-y-5" style={{ overflowWrap: "anywhere" }}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-semibold">Customer reviews & feedback</h1><button type="button" disabled={busy} className="min-h-11 rounded-xl border border-border-strong px-4 py-2 text-sm" onClick={() => void run(async () => ({ ok: true }), "Feedback refreshed.")}>Refresh</button></div>
    <p className="max-w-3xl text-sm leading-7 text-ink-muted">Every submitted rating remains available here, including private, negative and withdrawn feedback. Product-improvement status and internal notes are separate from testimonial moderation. Publish only with current explicit permission; original wording and ratings cannot be changed. Public testimonials are labelled selected reviews.</p>
    {message && <p role="status" className="rounded-xl border border-border p-3 text-sm">{message}</p>}
    {error && <p role="alert" className="rounded-xl border border-danger p-3 text-sm">{error}</p>}
    <section className="space-y-4 rounded-2xl border border-border bg-paper p-5" aria-labelledby="feedback-trends">
      <h2 id="feedback-trends" className="text-lg font-semibold">Trends across all submitted feedback</h2>
      <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm"><p><strong>{String(trends.summary?.total || 0)}</strong> submissions</p><p>Average: <strong>{trends.summary?.average == null ? "No ratings yet" : `${String(trends.summary.average)} / 5`}</strong></p><p><strong>{String(trends.summary?.new_count || 0)}</strong> new</p></div>
      <div className="flex flex-wrap gap-4 text-xs">{[1,2,3,4,5].map(value => <p key={value}>{value} / 5: <strong>{String(trends.ratings.find(row => Number(row.rating) === value)?.count || 0)}</strong></p>)}</div>
      <div className="grid gap-5 lg:grid-cols-2"><div><h3 className="text-sm font-semibold">Categories</h3><ul className="mt-2 space-y-2 text-xs">{trends.categories.map(row => <li key={String(row.category)} className="flex flex-wrap justify-between gap-2"><span>{category(row.category)}</span><span>{String(row.count)} submissions · {String(row.average)} / 5</span></li>)}</ul></div><div><h3 className="text-sm font-semibold">Monthly trend (Africa/Lagos)</h3><ul className="mt-2 space-y-2 text-xs">{trends.months.map(row => <li key={String(row.month)} className="flex flex-wrap justify-between gap-2"><span>{String(row.month)}</span><span>{String(row.count)} submissions · {String(row.average)} / 5</span></li>)}</ul></div></div>
    </section>
    <div className="grid gap-3 sm:grid-cols-3"><label className="text-sm">Rating<select className={field} value={rating} onChange={event => setRating(event.target.value)}><option value="">All ratings</option>{[1,2,3,4,5].map(value => <option key={value} value={value}>{value} / 5</option>)}</select></label><label className="text-sm">Category<select className={field} value={feedbackCategory} onChange={event => setCategory(event.target.value)}><option value="">All categories</option><option value="UNCATEGORIZED">Uncategorized</option>{Object.entries(FEEDBACK_CATEGORIES).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label><label className="text-sm">Improvement status<select className={field} value={status} onChange={event => setStatus(event.target.value)}><option value="">All improvement statuses</option>{Object.entries(IMPROVEMENT_STATUSES).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label></div>
    <p className="text-xs text-ink-muted">Showing {filtered.length} of {rows.length} submissions.</p>
    {filtered.length === 0 && <p>No feedback matches these filters.</p>}
    {filtered.map(row => <FeedbackAdminRow key={`${String(row.id)}:${String(row.feedback_revision)}`} row={row} busy={busy} run={run} />)}
  </section>;
}
