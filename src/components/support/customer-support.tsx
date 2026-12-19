"use client";
import { useProductCapabilities } from "@/components/features/product-capabilities";

import Link from "next/link";
import { startVisiblePolling } from "@/lib/browser/visible-polling";
import { useCallback, useEffect, useState, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { PROJECT_CATEGORY_LABELS } from "@/lib/custom/contracts";
import * as support from "@/lib/actions/support-actions";
import * as reviews from "@/lib/actions/review-actions";
import { HELP_GUIDES } from "@/lib/support/knowledge";
import { useBusinessStore } from "@/lib/store";
import { BookOpen, MessageSquare, Plus, Sparkles } from "lucide-react";
import { openSupportAssistant } from "./support-navigation";
import { SupportStatus } from "./support-status";
import styles from "./support-workspace.module.css";
type Row = Record<string, unknown>;
export function CustomerSupport() {
  const { aiAssistant } = useProductCapabilities();
  const permissionDirty = useRef(false);
  const conversationPanel = useRef<HTMLDivElement>(null);
  const refreshVersion = useRef(0);
  const mode = useBusinessStore((s) => s.mode);
  const params = useSearchParams();
  const [projects, setProjects] = useState<Row[]>([]);
  const [loading, setLoading] = useState(mode === "live");
  const [project, setProject] = useState(params.get("project") || "");
  const [category, setCategory] = useState("WEBSITE_CONTENT");
  const [caseId, setCaseId] = useState(params.get("case") || ""),
    [cases, setCases] = useState<Row[]>([]),
    [data, setData] = useState<{
      case: Row;
      messages: Row[];
      project?: Row | null;
    } | null>(null),
    [subject, setSubject] = useState(""),
    [body, setBody] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [scopes, setScopes] = useState<string[]>([]),
    [history, setHistory] = useState<Row[]>([]),
    [rating, setRating] = useState(0),
    [quote, setQuote] = useState(""),
    [name, setName] = useState(""),
    [consent, setConsent] = useState(false);
  const refresh = useCallback(
    async (includeReviews = true) => {
      if (mode !== "live") return;
      const version = ++refreshVersion.current;
      try {
        const home = await support.supportHomeAction();
        if (version !== refreshVersion.current) return;
        setCases(home.cases);
        setProjects(home.projects);
        if (caseId) {
          const d = await support.supportCaseAction(caseId);
          if (version !== refreshVersion.current) return;
          setData(d);
          if (!permissionDirty.current)
            setScopes(
              Array.isArray(d.case.consent_scopes) ? d.case.consent_scopes : [],
            );
        }
        if (includeReviews) {
          try {
            const result = await reviews.reviewHomeAction();
            if (version === refreshVersion.current) setHistory(result.reviews);
          } catch {}
        }
      } catch {
        if (version !== refreshVersion.current) return;
        setError("Could not load support. Check your sign-in and connection.");
      } finally {
        if (version === refreshVersion.current) setLoading(false);
      }
    },
    [caseId, mode],
  );
  useEffect(() => {
    let initial = true;
    const stop = startVisiblePolling(() => {
      const includeReviews = initial;
      initial = false;
      return refresh(includeReviews);
    }, 30000);
    return () => {
      stop();
      refreshVersion.current++;
    };
  }, [refresh]);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await fn();
      if (
        result &&
        typeof result === "object" &&
        "ok" in result &&
        result.ok === false
      )
        throw Error(
          "error" in result
            ? String(result.error)
            : "Could not complete the action.",
        );
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  function focusConversation() {
    if (window.matchMedia("(max-width:1279px)").matches)
      requestAnimationFrame(() => { conversationPanel.current?.scrollIntoView({ block: "start", behavior: "auto" }); conversationPanel.current?.focus({ preventScroll: true }); });
  }
  if (mode !== "live")
    return (
      <div className="rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-xl font-semibold">
          Explore the guides in demo mode
        </h2>
        <p className="mt-3 text-sm text-ink-muted">
          Sign in to your live business account to contact support, authorize
          assistance or leave feedback.
        </p>
        <a
          className="mt-4 inline-block text-primary underline"
          href="/login?next=support"
        >
          Sign in for personal help →
        </a>
      </div>
    );
  return (
    <section className="space-y-6" style={{ overflowWrap: "anywhere" }}>
      <header className={styles.heading}>
        <div><h1>Help & support</h1>
        <p>
          Start with JKTL AI and the platform guides. Ask for a person whenever you need
          one. Never send passwords, card details, OTPs or private customer
          records.
        </p></div>
        <div className={styles.tools}>{aiAssistant && <button type="button" className={styles.primary} onClick={event => openSupportAssistant(event.currentTarget)}><Sparkles size={16} aria-hidden="true" />Ask AI first</button>}<Link prefetch={false} href="/help"><BookOpen size={16} aria-hidden="true" />Knowledge base</Link></div>
      </header>
      {error && (
        <p role="alert" className="rounded-xl border border-danger p-4 text-sm">
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl border border-border bg-surface p-4 text-sm"
        >
          {notice}
        </p>
      )}
      <div className="grid gap-6 xl:grid-cols-[260px_1fr]">
        <aside id="conversations" className={`${styles.customerAside} order-2 xl:order-1`} aria-label="Your support conversations">
          <button
            type="button"
            className={styles.new}
            disabled={busy}
            onClick={() => {
              setCaseId("");
              permissionDirty.current = false;
              setData(null);
              setSubject("");
              setBody("");
              focusConversation();
            }}
          >
            <Plus size={16} aria-hidden="true" />New conversation
          </button>
          <h2 className={styles.queueHeading}>Your conversations<span>{cases.length}</span></h2>
          <div className={styles.customerCases} aria-busy={loading}>
            {!cases.length && <p className={styles.empty} role="status"><MessageSquare size={23} aria-hidden="true" />{loading ? "Loading conversations…" : "Your conversations will appear here after you send a question."}</p>}
            {cases.map((c) => (
              <button
                type="button"
                disabled={busy}
                aria-pressed={caseId === c.id}
                className={styles.caseButton}
                key={String(c.id)}
                onClick={() => {
                  permissionDirty.current = false;
                  setData(null);
                  setCaseId(String(c.id));
                  focusConversation();
                }}
              >
                <strong>{String(c.subject)}</strong>
                <div className="mt-2"><SupportStatus status={c.status} /></div>
              </button>
            ))}
          </div>
        </aside>
        <div ref={conversationPanel} tabIndex={-1} role="region" aria-label="Support conversation" className="order-1 scroll-mt-20 rounded-2xl border border-border bg-paper p-5 focus-visible:outline-2 focus-visible:outline-primary xl:order-2">
          {!caseId ? (
            <form
              id="support-compose"
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  const r = await support.createSupportCaseAction({
                    subject,
                    message: body,
                    customProjectId: project || undefined,
                    projectCategory: project ? category : undefined,
                  });
                  if (!r.ok) throw Error(r.error);
                  setCaseId(r.id!);
                  setBody("");
                });
              }}
            >
              <div><h2 className={styles.newTitle}>Start a conversation</h2><p className={styles.newIntro}>Tell us what you need. JKTL AI helps first, and you can ask the team to take over.</p></div>
              {projects.length > 0 && (
                <label className="block text-sm">
                  Related project
                  <select
                    className="mt-2 w-full rounded-xl border border-border bg-paper p-3"
                    value={project}
                    onChange={(e) => setProject(e.target.value)}
                  >
                    <option value="">General account support</option>
                    {projects.map((p) => (
                      <option key={String(p.id)} value={String(p.id)}>
                        {String(p.name)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {project && (
                <label className="block text-sm">
                  Category
                  <select
                    className="mt-2 w-full rounded-xl border border-border bg-paper p-3"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {Object.entries(PROJECT_CATEGORY_LABELS).map(
                      ([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              )}
              <label className="block text-sm">
                What do you need help with?
                <input
                  required
                  minLength={3}
                  maxLength={160}
                  placeholder="e.g. Connect my custom domain"
                  className="mt-2 w-full rounded-xl border border-border-strong bg-paper p-3"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                Describe what you tried
                <textarea
                  required
                  maxLength={3000}
                  placeholder="What were you trying to do, and what happened?"
                  className="mt-2 min-h-32 w-full rounded-xl border border-border-strong bg-paper p-3"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
              </label>
              <button
                disabled={busy}
                className="rounded-xl bg-primary px-5 py-3 text-on-primary"
              >
                {busy ? "Finding help…" : "Ask JKTL AI"}
              </button>
            </form>
          ) : data && data.case.id === caseId ? (
            <>
              <h2 className="text-xl font-semibold">
                {String(data.case.subject)}
              </h2>
              {data.project && (
                <p className="my-3 text-sm">
                  Project: {String(data.project.name)} ·{" "}
                  {String(data.case.project_category || "")}
                </p>
              )}
              <p className="my-3 text-sm text-ink-muted">
                {data.case.status === "AI"
                  ? "Guide assistant"
                  : data.case.status === "WAITING"
                    ? "Waiting for a support agent"
                    : data.case.status === "ESCALATED"
                      ? "Escalated to a team member"
                      : data.case.status === "RESOLVED"
                        ? "Resolved"
                        : "A support agent has taken over"}
              </p>
              <div
                className="max-h-[550px] space-y-4 overflow-auto"
                aria-live="polite"
              >
                {data.messages.map((m) => (
                  <article
                    className="rounded-xl bg-surface p-4 text-sm leading-7"
                    key={String(m.id)}
                  >
                    <strong className="text-xs uppercase tracking-wider">
                      {m.sender === "assistant"
                        ? "JKTL assistant"
                        : m.sender === "support"
                          ? "JKTL support"
                          : m.sender === "user"
                            ? "You"
                            : "Update"}
                    </strong>
                    <p className="mt-2 whitespace-pre-wrap">{String(m.body)}</p>
                    {Array.isArray(m.guide_ids) &&
                      m.guide_ids.map((g) => {
                        const guide = HELP_GUIDES.find((h) => h.id === g);
                        return guide ? (
                          <a
                            key={String(g)}
                            className="mt-2 block text-primary underline"
                            href={"#" + guide.id}
                            onClick={() => {
                              const element = document.getElementById(guide.id);
                              if (element instanceof HTMLDetailsElement)
                                element.open = true;
                            }}
                          >
                            {guide.title} →
                          </a>
                        ) : null;
                      })}
                  </article>
                ))}
              </div>
              {data.case.status !== "RESOLVED" && (
                <>
                  <form
                    className="mt-5 flex flex-col gap-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run(async () => {
                        const r = await support.sendSupportMessageAction(
                          caseId,
                          body,
                        );
                        if (!r.ok) throw Error(r.error);
                        setBody("");
                      });
                    }}
                  >
                    <label className="text-sm">
                      Your message
                      <textarea
                        required
                        maxLength={3000}
                        className="mt-2 min-h-24 w-full rounded-xl border border-border-strong bg-paper p-3"
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                      />
                    </label>
                    <button
                      disabled={busy}
                      className="self-start rounded-xl bg-primary px-5 py-3 text-on-primary"
                    >
                      {busy ? "Sending…" : "Send message"}
                    </button>
                  </form>
                  <div className="mt-4 flex flex-wrap gap-3 text-sm">
                    <button
                      disabled={busy || data.case.status !== "AI"}
                      className="rounded-xl border border-border-strong p-3"
                      onClick={() =>
                        void run(() => support.requestHumanAction(caseId))
                      }
                    >
                      Talk to a person
                    </button>
                    <button
                      disabled={busy || data.case.status === "ESCALATED"}
                      className="rounded-xl border border-border-strong p-3"
                      onClick={() =>
                        void run(() => support.requestHumanAction(caseId, true))
                      }
                    >
                      Request team review
                    </button>
                  </div>
                </>
              )}
              {["WAITING", "HUMAN"].includes(String(data.case.status)) && (
                <fieldset className="mt-6 rounded-xl border border-border-strong p-4 text-sm">
                  <legend className="px-2 font-semibold">
                    Optional website assistance
                  </legend>
                  <p className="mb-4 leading-7 text-ink-muted">
                    Only the business owner can grant access. Applies to this
                    case for 24 hours. Agents can work on an unpublished draft,
                    retain the selected template, and publish your first free
                    website only if separately authorized. No payments,
                    credentials or customer records.
                  </p>
                  {[
                    [
                      "website_draft",
                      "Allow the assigned agent to view and edit my unpublished website draft",
                    ],
                    [
                      "website_publish",
                      "Also allow the first free website publication",
                    ],
                  ].map(([scope, label]) => (
                    <label key={scope} className="mb-3 flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={scopes.includes(scope)}
                        onChange={(e) => {
                          permissionDirty.current = true;
                          setScopes((s) =>
                            e.target.checked
                              ? [...s, scope]
                              : s.filter((v) => v !== scope),
                          );
                        }}
                      />
                      {label}
                    </label>
                  ))}
                  <div className="flex flex-wrap gap-3">
                    <button
                      disabled={busy}
                      className="rounded-lg bg-primary px-4 py-2 text-on-primary"
                      onClick={() =>
                        void run(() =>
                          support
                            .grantSupportAction(caseId, scopes)
                            .then((r) => {
                              if (r.ok) permissionDirty.current = false;
                              return r;
                            }),
                        )
                      }
                    >
                      Save permissions
                    </button>
                    <button
                      disabled={busy}
                      className="rounded-lg border border-border-strong px-4 py-2"
                      onClick={() =>
                        void run(() =>
                          support.grantSupportAction(caseId, []).then((r) => {
                            if (r.ok) permissionDirty.current = false;
                            return r;
                          }),
                        )
                      }
                    >
                      Revoke assistance
                    </button>
                  </div>
                  <p className="mt-3 text-xs text-ink-muted">
                    Current expiry:{" "}
                    {data.case.consent_until
                      ? new Date(
                          String(data.case.consent_until),
                        ).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })
                      : "No active grant"}
                  </p>
                </fieldset>
              )}
            </>
          ) : (
            <p role="status">Loading conversation…</p>
          )}
        </div>
      </div>
      <section
        id="feedback"
        className="rounded-2xl border border-border bg-paper p-5"
      >
        <h2 className="text-2xl font-semibold">Your experience with JKTL</h2>
        <p className="my-3 text-sm leading-7 text-ink-muted">
          All ratings are welcome. A positive rating is never required for
          support. Only the business owner can submit or withdraw a review.
        </p>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const result = await reviews.submitBusinessReviewAction({
                rating,
                quote,
                displayName: name,
                publicConsent: consent,
              });
              if (!result.ok) throw Error(result.error);
              setQuote("");
              setNotice("Feedback saved. Thank you.");
            });
          }}
        >
          <label className="block text-sm">
            Rating
            <select
              className="ml-3 rounded-lg border border-border-strong bg-paper p-2"
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
            >
              <option value={0} disabled>
                Choose a rating
              </option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} / 5
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Display name
            <input
              required
              minLength={2}
              maxLength={100}
              className="mt-2 w-full rounded-xl border border-border-strong bg-paper p-3"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            Your feedback
            <textarea
              required
              minLength={20}
              maxLength={1500}
              className="mt-2 min-h-28 w-full rounded-xl border border-border-strong bg-paper p-3"
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
            />
          </label>
          <label className="flex items-start gap-3 text-sm leading-6">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            I allow JKTL to publish this exact review, rating, display name and
            business name on its main site. This is optional; I can withdraw
            permission here.
          </label>
          <button
            disabled={busy}
            className="rounded-xl bg-primary px-5 py-3 text-on-primary"
          >
            Save feedback
          </button>
        </form>
        <div className="mt-6 space-y-3">
          {history.map((r) => (
            <article
              className="rounded-xl bg-surface p-4 text-sm"
              key={String(r.id)}
            >
              <p>
                {String(r.rating)} / 5 · {String(r.status)}
              </p>
              <p className="my-3">{String(r.quote)}</p>
              {r.status !== "WITHDRAWN" && (
                <button
                  className="text-primary underline"
                  onClick={() =>
                    void run(() =>
                      reviews.withdrawBusinessReviewAction(String(r.id)),
                    )
                  }
                >
                  Withdraw this review
                </button>
              )}
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}
