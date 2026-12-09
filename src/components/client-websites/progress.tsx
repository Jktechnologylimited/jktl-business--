"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { WEBSITE_PROGRESS, type WebsiteProgressCounts, type WebsiteProgressFilter } from "@/lib/client-websites/model";

export function ClientWebsiteProgress({ counts, filter = "" }: { counts: WebsiteProgressCounts; filter?: WebsiteProgressFilter }) {
  const router = useRouter();
  return <section aria-labelledby="client-progress-title" className="space-y-4 rounded-xl border border-border bg-paper p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="client-progress-title" className="font-semibold">Website progress</h2><p className="mt-1 text-sm leading-6 text-ink-muted">{counts.total} prepared · {counts.handed_over + counts.published} handed over · {counts.published} currently published</p></div>
      <button type="button" onClick={() => router.refresh()} className="min-h-11 rounded-lg border border-border px-3 text-sm font-semibold">Refresh progress</button>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
      {WEBSITE_PROGRESS.map(([id, label]) => <Link key={id} prefetch={false} href={`/admin/client-websites?progress=${id}`} aria-current={filter === id ? "page" : undefined} className={`min-w-0 rounded-lg border p-3 ${filter === id ? "border-primary bg-surface" : "border-border"}`}>
        <span className={`block text-2xl font-semibold ${id === "draft" ? "text-warning" : ["handed_over", "published"].includes(id) ? "text-success" : "text-info"}`}>{counts[id]}</span><span className="mt-1 block text-xs leading-5 text-ink-muted">{label}</span>
      </Link>)}
    </div>
    <div className="flex flex-wrap items-center gap-4 text-sm">
      <Link href="/admin/client-websites" prefetch={false} className="inline-flex min-h-11 items-center font-semibold text-primary-strong underline" aria-current={filter === "" ? "page" : undefined}>All websites</Link>
      {counts.attention > 0 && <Link href="/admin/client-websites?progress=attention" prefetch={false} className="inline-flex min-h-11 items-center font-semibold text-warning underline" aria-current={filter === "attention" ? "page" : undefined}>Needs attention ({counts.attention})</Link>}
      <span className="text-xs leading-6 text-ink-muted">Counts cover all your client websites. Each website appears in its current stage.</span>
    </div>
  </section>;
}
