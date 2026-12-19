"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArchiveRestore, EyeOff, Trash2 } from "lucide-react";
import type { WebsiteLifecycle } from "@/lib/websites/lifecycle";
import { changeWebsiteLifecycleAction } from "@/lib/actions/website-lifecycle-actions";
import { useBusinessStore } from "@/lib/store";

function date(value: string | null) {
  return value ? new Intl.DateTimeFormat("en-NG", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(value)) + " (WAT)" : "Unavailable";
}

export function WebsiteLifecycleSettings({ website }: { website: WebsiteLifecycle }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [operation, setOperation] = useState<"unpublish" | "delete">("unpublish");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const setProfile = useBusinessStore(s => s.setWebsiteProfile);
  function open(action: "unpublish" | "delete") {
    setOperation(action); setConfirmation(""); setError(""); setDialogOpen(true); dialog.current?.showModal();
  }
  async function submit(action: "unpublish" | "delete" | "restore") {
    setBusy(true); setError("");
    try {
      const result = await changeWebsiteLifecycleAction({ siteId: website.siteId, operation: action, confirmation });
      if (!result.ok) { setError(result.error); return; }
      if (result.data.profile) setProfile(result.data.profile);
      dialog.current?.close();
      router.push(action === "delete" ? "/business/website/deleted" : "/business/website");
      router.refresh();
    } catch { setError("Could not reach the server. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-6">
    <header>
      <Link href="/business/website" className="text-sm text-blue-600 underline">Back to your websites</Link>
      <h1 className="mt-4 text-2xl font-semibold">Website settings</h1>
      <p className="mt-2 break-words text-lg font-medium">{website.name}</p>
      {website.address && <p className="mt-1 break-all text-sm text-ink-muted">{website.address}</p>}
    </header>
    <section className="rounded-xl border border-border bg-paper p-5">
      <h2 className="font-semibold">Subscription and domains</h2>
      <p className="mt-2 text-sm leading-7 text-ink-muted">{website.activePaidPlan ? "This business has an active paid website plan. " : ""}Unpublishing or deleting a website does not cancel subscriptions, registered domains or invoices. Your business account and other websites stay available.</p>
      {website.customDomain && <p className="mt-2 break-words text-sm">Connected custom domain: <strong>{website.customDomain}</strong>. Its registration and billing remain yours; the website stops serving content while removed.</p>}
      <Link href={website.billingUrl} className="mt-3 inline-flex min-h-11 items-center text-sm text-blue-600 underline">Manage subscription and billing</Link>
    </section>
    {website.deletedAt ? <section className="rounded-xl border border-border bg-paper p-5">
      <h2 className="font-semibold">{website.purgedAt ? "Website content permanently removed" : "Recently deleted"}</h2>
      <p className="mt-2 text-sm leading-7 text-ink-muted">{website.canRestore ? `Restore before ${date(website.scheduledPurgeAt)}. Restoring keeps the same design and address, as an unpublished draft.` : "The recovery period has ended. This address remains reserved to protect previously shared links."}</p>
      {website.canRestore && <button type="button" disabled={busy} onClick={() => void submit("restore")} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-on-primary"><ArchiveRestore size={17} aria-hidden="true" />{busy ? "Restoring…" : "Restore website"}</button>}
    </section> : <section aria-labelledby="website-danger-zone" className="rounded-xl border border-red-300 bg-paper p-5">
      <h2 id="website-danger-zone" className="flex items-center gap-2 font-semibold"><AlertTriangle size={18} className="text-red-600" aria-hidden="true" />Danger Zone</h2>
      <div className="mt-5 space-y-5">
        <div>
          <h3 className="font-medium">Unpublish website</h3>
          <p className="mt-1 text-sm leading-7 text-ink-muted">Remove public access while keeping your content, editor and reserved address. Publish again when you are ready.</p>
          <button type="button" disabled={busy || !website.published} onClick={() => open("unpublish")} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium disabled:opacity-50"><EyeOff size={16} aria-hidden="true" />{website.published ? "Unpublish website" : "Already unpublished"}</button>
        </div>
        <div className="border-t border-border pt-5">
          <h3 className="font-medium">Delete website</h3>
          <p className="mt-1 text-sm leading-7 text-ink-muted">Take this website offline and move it to Recently Deleted for 30 days. After that, its template content is permanently removed. Shared business records and media are retained.</p>
          <button type="button" disabled={busy} onClick={() => open("delete")} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-red-400 px-4 py-2 text-sm font-medium text-red-700"><Trash2 size={16} aria-hidden="true" />Delete website</button>
        </div>
      </div>
    </section>}
    {error && !dialogOpen && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <dialog ref={dialog} aria-labelledby="website-lifecycle-confirm-title" onClose={() => setDialogOpen(false)} onCancel={event => { if (busy) event.preventDefault(); }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-border bg-paper p-6 text-ink backdrop:bg-black/50">
      <h2 id="website-lifecycle-confirm-title" className="text-xl font-semibold">{operation === "delete" ? "Delete" : "Unpublish"} {website.name}?</h2>
      <p className="mt-3 break-all text-sm text-ink-muted">{website.address || "Unpublished website"}</p>
      <p className="mt-3 text-sm leading-7">{operation === "delete" ? "The website and its previews will be unavailable. You have 30 days to restore its content. Your business account, invoices, subscriptions and domain registrations are kept." : "The website stops being publicly accessible. Your content, subscription and reserved address are kept, and you can publish again."}</p>
      {operation === "delete" && <label className="mt-4 block text-sm font-medium">Type <strong>{website.name}</strong> to confirm<input autoComplete="off" value={confirmation} onChange={event => setConfirmation(event.target.value)} className="mt-2 block min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2" /></label>}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button type="button" disabled={busy} onClick={() => dialog.current?.close()} className="min-h-11 rounded-lg border border-border px-4 py-2">Cancel</button>
        <button type="button" disabled={busy || (operation === "delete" && confirmation.trim() !== website.name)} onClick={() => void submit(operation)} className="min-h-11 rounded-lg bg-red-700 px-4 py-2 font-medium text-white disabled:opacity-50">{busy ? "Updating…" : operation === "delete" ? "Delete website" : "Unpublish website"}</button>
      </div>
    </dialog>
  </div>;
}

export function RecentlyDeletedWebsites({ websites }: { websites: WebsiteLifecycle[] }) {
  return <section className="space-y-5">
    <Link href="/business/website" className="text-sm text-blue-600 underline">Back to your websites</Link>
    <h1 className="text-2xl font-semibold">Recently Deleted</h1>
    <p className="max-w-2xl text-sm leading-7 text-ink-muted">Website content is recoverable for 30 days. Restoration keeps the same site and address as an unpublished draft. Your business account and billing remain available.</p>
    {!websites.length && <p className="rounded-xl border border-border bg-paper p-5">You have no recently deleted websites.</p>}
    <div className="grid gap-4 md:grid-cols-2">{websites.map(site => <article key={site.siteId} className="rounded-xl border border-border bg-paper p-5">
      <h2 className="font-semibold">{site.name}</h2>
      <p className="mt-2 break-all text-sm text-ink-muted">{site.address}</p>
      <p className="mt-3 text-sm">Deleted: {date(site.deletedAt)}</p>
      <p className="mt-2 text-sm">{site.canRestore ? "Restore before: " + date(site.scheduledPurgeAt) : "Recovery period ended; cleanup is pending."}</p>
      <Link href={"/business/website/settings?site=" + site.siteId} className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-blue-600 underline">{site.canRestore ? "Review and restore" : "View details"}</Link>
    </article>)}</div>
  </section>;
}
