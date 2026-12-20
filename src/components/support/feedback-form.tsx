"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Star } from "lucide-react";
import { useBusinessStore } from "@/lib/store";
import * as reviews from "@/lib/actions/review-actions";
import { FEEDBACK_CATEGORIES, IMPROVEMENT_STATUSES, type FeedbackCategory, type ImprovementStatus } from "@/lib/reviews/model";

type Home = Awaited<ReturnType<typeof reviews.reviewHomeAction>>;
function date(value: unknown) {
  return new Date(String(value)).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" });
}

/** The dashboard and Help & Support use the same submission and history flow. */
export function FeedbackForm({ headingLevel = 2 }: { headingLevel?: 1 | 2 }) {
  const mode = useBusinessStore(s => s.mode);
  const uid = useId();
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const HistoryHeading = headingLevel === 1 ? "h2" : "h3";
  const [home, setHome] = useState<Home | null>(null);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(0);
  const [quote, setQuote] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<FeedbackCategory | "">("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const refresh = useCallback(async () => {
    const result = await reviews.reviewHomeAction();
    setHome(result);
  }, []);
  useEffect(() => {
    if (mode !== "live") return;
    let active = true;
    void reviews.reviewHomeAction().then(result => {
      if (active) setHome(result);
    }).catch(() => {
      if (active) setError("Could not load your feedback. Refresh your sign-in and try again.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [mode]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await reviews.submitBusinessReviewAction({ rating, quote, displayName: name, publicConsent: consent, category: category || null });
      if (!result.ok) throw Error(result.error);
      setQuote(""); setRating(0); setConsent(false); setCategory("");
      setNotice("Feedback saved. Thank you for helping us improve JKTL Business.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save feedback. Please try again.");
    } finally {
      submitting.current = false; setBusy(false);
    }
  }
  async function withdraw(reviewId: string) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await reviews.withdrawBusinessReviewAction(reviewId);
      if (!result.ok) throw Error(result.error);
      setNotice("Public-use permission withdrawn. Your original feedback remains available to JKTL administrators.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not withdraw public permission.");
    } finally {
      submitting.current = false; setBusy(false);
    }
  }
  if (mode !== "live") return <section id="feedback" className="rounded-2xl border border-border bg-paper p-5"><Heading className="text-2xl font-semibold">Rate JKTL Business / Share Feedback</Heading><p className="mt-3 text-sm text-ink-muted">Sign in to your live business account to share feedback and review your previous submissions.</p></section>;
  return <section id="feedback" className="space-y-5 rounded-2xl border border-border bg-paper p-5 sm:p-6" style={{ overflowWrap: "anywhere" }}>
    <div><Heading className="text-2xl font-semibold">Rate JKTL Business / Share Feedback</Heading><p className="mt-3 text-sm leading-7 text-ink-muted">Tell us about JKTL Business itself. Positive and negative feedback are equally welcome. Feedback is private by default, and support is always available regardless of your rating. Only the business owner can submit feedback or withdraw public-use permission.</p></div>
    {error && <p role="alert" className="rounded-xl border border-danger p-3 text-sm">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-border bg-surface p-3 text-sm">{notice}</p>}
    {loading && <p role="status" className="text-sm text-ink-muted">Loading your feedback history…</p>}
    {home && !home.submissionDue && <p className="rounded-xl border border-border bg-surface p-4 text-sm leading-7">Your feedback is saved. To prevent duplicate submissions, feedback can be submitted every 90 days. You can submit again {home.nextSubmissionAt ? `on ${date(home.nextSubmissionAt)}` : "after 90 days"}. You can always review your history here or <Link href="/business/help" className="text-primary underline">contact support</Link>.</p>}
    <form className="space-y-5" onSubmit={event => void submit(event)}>
      <fieldset disabled={busy}>
        <legend className="text-sm font-semibold">How has your experience with JKTL Business been?</legend>
        <p id={uid + "-rating-hint"} className="mt-1 text-xs leading-6 text-ink-muted">Choose 1 to 5 stars. 1 is very poor; 5 is excellent.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map(value => <label key={value} className="relative cursor-pointer">
            <input className="peer sr-only" type="radio" name={uid + "-rating"} value={value} checked={rating === value} onChange={() => setRating(value)} required aria-label={`${value} ${value === 1 ? "star" : "stars"}`} aria-describedby={uid + "-rating-hint"} />
            <span className="flex min-h-11 min-w-11 flex-col items-center justify-center rounded-lg border border-border-strong p-2 text-ink peer-checked:border-primary peer-checked:bg-surface peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary"><Star size={23} fill={value <= rating ? "currentColor" : "none"} aria-hidden="true" /><span className="mt-1 text-xs" aria-hidden="true">{value}</span></span>
          </label>)}
        </div>
      </fieldset>
      <label className="block text-sm">Your name<input required minLength={2} maxLength={100} autoComplete="name" className="mt-2 w-full rounded-xl border border-border-strong bg-paper p-3" value={name} disabled={busy} onChange={e => setName(e.target.value)} /></label>
      <label className="block text-sm">What do you like, and what could we improve?<textarea required minLength={20} maxLength={1500} className="mt-2 min-h-32 w-full rounded-xl border border-border-strong bg-paper p-3" value={quote} disabled={busy} onChange={e => setQuote(e.target.value)} /><span className="mt-1 block text-xs text-ink-muted">20–1,500 characters. Please leave out passwords and sensitive customer information.</span></label>
      <label className="block text-sm">Feedback category <span className="text-ink-muted">(optional)</span><select className="mt-2 w-full rounded-xl border border-border-strong bg-paper p-3" value={category} disabled={busy} onChange={e => setCategory(e.target.value as FeedbackCategory | "")}><option value="">No category selected</option>{Object.entries(FEEDBACK_CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="flex items-start gap-3 text-sm leading-7"><input type="checkbox" className="mt-1.5 size-5 shrink-0" checked={consent} disabled={busy} onChange={e => setConsent(e.target.checked)} /><span>Optional public-use permission: I allow JKTL to publish this exact feedback, rating, name and business name on its main website. Permission does not publish feedback automatically. I can withdraw it here at any time.</span></label>
      <button type="submit" disabled={busy || loading || !home || !home.submissionDue} className="min-h-11 rounded-xl bg-primary px-5 py-3 text-on-primary disabled:opacity-50">{busy ? "Saving…" : "Submit Feedback"}</button>
    </form>
    <div className="space-y-4 border-t border-border pt-5">
      <HistoryHeading className="text-lg font-semibold">Your previous submissions</HistoryHeading>
      {home?.reviews.length === 0 && <p className="text-sm text-ink-muted">Your feedback history will appear here after you submit.</p>}
      {home?.reviews.map(row => <article key={String(row.id)} className="rounded-xl bg-surface p-4 text-sm">
        <p className="font-medium">{String(row.rating)} / 5 · {date(row.created_at)}</p>
        <p className="mt-2 text-xs text-ink-muted">{FEEDBACK_CATEGORIES[row.category as FeedbackCategory] || "Uncategorized"} · {IMPROVEMENT_STATUSES[row.improvement_status as ImprovementStatus] || "New"}</p>
        <p className="my-3 whitespace-pre-wrap leading-7">{String(row.quote)}</p>
        <p className="text-xs leading-6 text-ink-muted">{row.public_consent ? row.status === "PUBLISHED" ? "Public-use permission granted · Published" : "Public-use permission granted · Awaiting publication review or kept private" : row.status === "WITHDRAWN" ? "Public-use permission withdrawn · Private" : "Private · No public-use permission"}</p>
        {Boolean(row.public_consent) && <button type="button" disabled={busy} className="mt-3 min-h-11 text-primary underline disabled:opacity-50" onClick={() => void withdraw(String(row.id))}>Withdraw public-use permission</button>}
      </article>)}
    </div>
    <p className="text-sm"><Link href="/business/help" className="text-primary underline">Need a reply? Start or continue a support conversation.</Link></p>
  </section>;
}
