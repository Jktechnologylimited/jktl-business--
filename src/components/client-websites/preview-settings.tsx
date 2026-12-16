"use client";

import { useEffect, useId, useState } from "react";
import { Copy, ExternalLink, Link2, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import * as actions from "@/lib/actions/client-website-actions";
import type { PreviewExpiration, PreviewLinkInfo, PreviewSettingsInput } from "@/lib/client-websites/model";

const buttonClass = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-semibold disabled:opacity-50";
const inputClass = "mt-2 block w-full min-w-0 rounded-lg border border-border bg-paper px-3 py-3 text-sm text-ink disabled:opacity-60";
const expirationOptions: { value: PreviewExpiration; label: string }[] = [
  { value: "never", label: "Never expire" },
  { value: "7d", label: "Expire after 7 days" },
  { value: "30d", label: "Expire after 30 days" },
  { value: "60d", label: "Expire after 60 days" },
  { value: "90d", label: "Expire after 90 days" },
  { value: "custom", label: "Custom expiration date" },
];

function localDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function readableDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(new Date(value));
}
type Result = { ok: true; preview: PreviewLinkInfo; url?: string | null } | { ok: false; error: string };

export function ClientPreviewSettings({
  draftId, disabled = false, unsavedChanges = false,
}: { draftId: string; disabled?: boolean; unsavedChanges?: boolean }) {
  const router = useRouter();
  const id = useId();
  const [preview, setPreview] = useState<PreviewLinkInfo | null>(null);
  const [expiration, setExpiration] = useState<PreviewExpiration>("never");
  const [customDate, setCustomDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void actions.getClientPreviewAction(draftId).then(result => {
      if (!active) return;
      if (!result.ok) { setError(result.error); setLoading(false); return; }
      setPreview(result.preview);
      setExpiration(result.preview.expiration || (result.preview.expiresAt ? "custom" : "never"));
      setCustomDate(localDate(result.preview.expiresAt));
      setLoading(false);
    }).catch(() => {
      if (active) { setError("Could not load preview settings. Please try again."); setLoading(false); }
    });
    return () => { active = false; };
  }, [draftId, attempt]);

  function settings(): PreviewSettingsInput {
    if (expiration !== "custom") return { expiration };
    const date = new Date(customDate);
    if (!customDate || !Number.isFinite(date.getTime()) || date.getTime() <= Date.now())
      throw Error("Choose a future custom expiration date and time.");
    return { expiration, expiresAt: date.toISOString() };
  }
  async function change(task: () => Promise<Result>, success: string) {
    if (busy || disabled) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await task();
      if (!result.ok) {
        setError(result.error);
        setLoading(true);
        setAttempt(current => current + 1);
        router.refresh();
        return;
      }
      setPreview(result.preview);
      setExpiration(result.preview.expiration || (result.preview.expiresAt ? "custom" : "never"));
      setCustomDate(localDate(result.preview.expiresAt));
      setMessage(success);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error && cause.message.startsWith("Choose a future")
        ? cause.message : "Could not confirm the preview change. Reload to check the saved state before trying again.");
    } finally { setBusy(false); }
  }
  const blocked = disabled || busy || loading || unsavedChanges;
  const status = preview?.status;
  const hasPreview = preview && status !== "not_created";

  return (
    <section className="min-w-0 space-y-5" aria-labelledby={`${id}-heading`}>
      <div>
        <h3 id={`${id}-heading`} className="text-lg font-semibold">Preview Link</h3>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-ink-muted">
          This view-only link shows the latest saved website without signup. Visitors can explore its pages and responsive layouts. Forms, payments and account access are disabled.
        </p>
        <p className="mt-2 text-xs leading-6 text-ink-muted">
          Anyone with this link can view the draft. Keep it within the intended audience. An active preview does not approve prospect outreach; the owner must review and approve sharing separately.
        </p>
      </div>
      {loading && <p role="status" className="flex items-center gap-2 text-sm text-ink-muted"><LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> Loading preview settings…</p>}
      {error && <p role="alert" className="rounded-lg border border-border bg-surface p-3 text-sm leading-7 text-danger">{error}</p>}
      {message && <p role="status" className="rounded-lg border border-border bg-surface p-3 text-sm text-success">{message}</p>}
      {!loading && !preview && <button type="button" className={buttonClass} onClick={() => { setLoading(true); setError(""); setAttempt(current => current + 1); }}>Try again</button>}
      {preview && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-semibold">Status</span>
            <span className={`rounded-full border border-border px-3 py-1.5 text-xs font-semibold ${status === "active" ? "text-success" : status === "expired" ? "text-warning" : status === "revoked" ? "text-danger" : "text-ink-muted"}`}>
              {status === "active" ? "Active" : status === "expired" ? "Expired" : status === "revoked" ? "Revoked" : "Not created"}
            </span>
            {hasPreview && <span className="text-ink-muted">{preview.expiresAt ? `Expires ${readableDate(preview.expiresAt)}` : "Never expires"}</span>}
          </div>
          {preview.handedOver ? (
            <p className="rounded-lg border border-border bg-surface p-4 text-sm leading-7 text-ink-muted">This preview is closed after handover. The client’s live website and Business account are separate and continue working.</p>
          ) : (
            <>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <div className="min-w-0 text-sm font-semibold">
                  <label htmlFor={`${id}-expiration`}>Expiration</label>
                  <select id={`${id}-expiration`} className={inputClass} value={expiration} disabled={disabled || busy} onChange={event => { setExpiration(event.target.value as PreviewExpiration); setMessage(""); setError(""); }}>
                    {expirationOptions.map(option => <option value={option.value} key={option.value}>{option.label}</option>)}
                  </select>
                </div>
                {expiration === "custom" && <div className="min-w-0 text-sm font-semibold">
                  <label htmlFor={`${id}-custom`}>Custom expiration</label>
                  <input id={`${id}-custom`} type="datetime-local" className={inputClass} value={customDate} min={localDate(new Date().toISOString())} aria-describedby={`${id}-timezone`} disabled={disabled || busy} onChange={event => setCustomDate(event.target.value)} />
                  <p id={`${id}-timezone`} className="mt-1 text-xs font-normal leading-6 text-ink-muted">Uses your device’s local time. Choose a future date and time.</p>
                </div>}
              </div>
              {unsavedChanges && <p className="text-sm leading-7 text-warning">Save the website draft before creating, renewing or changing a preview link. You can still revoke access.</p>}
              <div className="flex flex-wrap gap-3">
                {status === "not_created" ? (
                  <button type="button" className={`${buttonClass} bg-primary text-on-primary`} disabled={blocked} onClick={() => void change(() => actions.createClientPreviewAction(draftId, settings()), "View-only preview link created.")}><Link2 size={16} aria-hidden="true" /> Create preview link</button>
                ) : (
                  <>
                    {status === "active" && <button type="button" className={buttonClass} disabled={blocked} onClick={() => void change(() => actions.updateClientPreviewExpirationAction(draftId, settings()), "Preview expiration updated. The link is unchanged.")}>Save expiration</button>}
                    {preview.canReactivate && <button type="button" className={buttonClass} disabled={blocked} onClick={() => {
                      if (window.confirm("Reactivate this preview? Anyone with its existing link will be able to view the latest saved website again."))
                        void change(() => actions.reactivateClientPreviewAction(draftId, settings()), "Preview reactivated. The existing link is unchanged.");
                    }}>Reactivate preview</button>}
                    {status !== "revoked" && <button type="button" className={buttonClass} disabled={disabled || busy} onClick={() => {
                      if (window.confirm("Revoke this preview link? It will stop providing access immediately."))
                        void change(() => actions.revokeClientPreviewAction(draftId), "Preview link revoked.");
                    }}>Revoke preview link</button>}
                    <button type="button" className={buttonClass} disabled={blocked} onClick={() => {
                      if (window.confirm("Generate a replacement preview link? The old link will stop working immediately. Use this if the link was compromised."))
                        void change(() => actions.regenerateClientPreviewAction(draftId, settings()), "Replacement preview link created. The previous link is closed.");
                    }}>Regenerate preview link</button>
                  </>
                )}
              </div>
              {hasPreview && !preview.url && <p className="rounded-lg border border-border bg-surface p-4 text-sm leading-7 text-ink-muted">The original URL for this older preview is not available here. Use the link you already shared. Changing expiration or reactivating keeps that URL. Generate a replacement only when you need a new link; the previous link will stop working.</p>}
              {preview.url && (
                <div className="min-w-0 space-y-3 rounded-xl border border-border bg-surface p-4">
                  <label htmlFor={`${id}-url`} className="block text-sm font-semibold">View-only preview URL<input id={`${id}-url`} className={inputClass} value={preview.url} readOnly onFocus={event => event.target.select()} /></label>
                  <div className="flex flex-wrap gap-3">
                    <button type="button" className={buttonClass} onClick={async () => {
                      try { await navigator.clipboard.writeText(preview.url!); setMessage("Preview link copied."); setError(""); }
                      catch { setError("Copy the preview URL from the field above."); }
                    }}><Copy size={16} aria-hidden="true" /> Copy link</button>
                    {status === "active" && <a href={preview.url} target="_blank" rel="noopener noreferrer" className={buttonClass}><ExternalLink size={16} aria-hidden="true" /> Open preview</a>}
                  </div>
                  {status !== "active" && <p className="text-xs leading-6 text-ink-muted">This link is {status}. Copying it does not restore access.</p>}
                </div>
              )}
            </>
          )}
          {preview.lastAccessedAt && <p className="text-xs leading-6 text-ink-muted">Last viewed {readableDate(preview.lastAccessedAt)}. Access timestamps are recorded periodically.</p>}
        </>
      )}
    </section>
  );
}
