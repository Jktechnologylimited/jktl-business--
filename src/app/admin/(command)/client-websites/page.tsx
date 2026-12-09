import Link from "next/link";
import { guardAdminPage } from "@/lib/admin-page-guard";
import { listDrafts, ownerDraft, draftProgressCounts, existingDraftPayment } from "@/lib/client-websites/store";
import { websiteProgressFilter } from "@/lib/client-websites/model";
import { ClientWebsiteProgress } from "@/components/client-websites/progress";
import { query } from "@/lib/custom/service";
import { ClientWebsiteStudio } from "@/components/client-websites/studio";
import { WorkspaceUnavailable } from "@/components/admin/workspace-unavailable";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; p?: string; new?: string; progress?: string }>;
}) {
  const actor = await guardAdminPage("manage_client_websites"),
    params = await searchParams;
  const page = /^\d{1,4}$/.test(params.p || "") ? Number(params.p) : 0;
  const filter = websiteProgressFilter(params.progress);
  const pageHref = (p: number) => `/admin/client-websites?${new URLSearchParams({p:String(p), ...(filter ? {progress:filter} : {})})}`;
  let data;
  try {
    data = await Promise.all([
      listDrafts(query, actor.id, page, filter),
      params.id
        ? ownerDraft(query, actor.id, params.id)
        : Promise.resolve(null),
      draftProgressCounts(query, actor.id),
      params.id ? existingDraftPayment(query, actor.id, params.id) : Promise.resolve(null),
    ]);
  } catch {
    return (
      <WorkspaceUnavailable
        title="Client websites could not be loaded"
        detail="Check the Business database connection and apply the latest platform migrations, then try again. Existing customer websites and accounts are unchanged."
      />
    );
  }
  const [list, draft, counts, payment] = data;
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Client websites</h1>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-ink-muted">
            Start here: build from a template, share a preview and hand the
            website over to the client. Track each website’s progress below.
          </p>
        </div>
        <Link
          href="/admin/client-websites?new=1"
          prefetch={false}
          className="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-on-primary"
        >
          Create client website
        </Link>
      </header>
      <ClientWebsiteProgress counts={counts} filter={filter}/>
      {!draft && !list.drafts.length && counts.total > 0 && <p className="rounded-lg border border-border p-4 text-sm text-ink-muted">No websites on this page match the selected stage. Use All websites to see your other clients.</p>}
      <ClientWebsiteStudio
        key={draft?.id || (params.new === "1" ? "new" : "list")}
        drafts={list.drafts}
        draft={draft}
        payment={payment}
        create={params.new === "1" || counts.total === 0}
      />
      {(page > 0 || list.hasMore) && (
        <nav
          aria-label="Client website pages"
          className="flex justify-between text-sm font-semibold text-primary-strong"
        >
          {page > 0 ? (
            <Link
              href={pageHref(page - 1)}
              prefetch={false}
            >
              Previous clients
            </Link>
          ) : (
            <span />
          )}
          {list.hasMore && (
            <Link
              href={pageHref(page + 1)}
              prefetch={false}
            >
              More clients
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
