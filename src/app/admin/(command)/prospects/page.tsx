import Link from "next/link";
import { SalesEngine } from "@/components/sales-engine/dashboard";
import { WorkspaceUnavailable } from "@/components/admin/workspace-unavailable";
import { dashboard, detail, query, origin } from "@/lib/sales/service";
import { listLeads } from "@/lib/sales/store";
import { templateOptions, type DashboardData, type HistoryItem } from "@/lib/sales/model";
import { guardAdminPage } from "@/lib/admin-page-guard";
import { ProspectWorkbench } from "@/components/admin/prospect-workbench";
import { getOutreachSettings, getProspectStats, listCountryRules, listProspects, listRuns } from "@/lib/db/prospects";

export const dynamic = "force-dynamic";

/**
 * The lead engine. Server-rendered: it reads platform-level tables and hands
 * the result to the client workbench, which drives the four pipeline actions
 * and calls `router.refresh()` after each one.
 *
 * Access is enforced by the `(command)` layout above this (which redirects
 * anyone without an admin session), and again inside every action, because a
 * server action is a public HTTP endpoint regardless of what renders it.
 */
export default async function AdminProspectsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Enforced here, not only in the navigation: a redirect on the layout is a
  // convenience, and this is the check that holds if the URL is typed directly.
  const actor = await guardAdminPage("run_lead_engine");
  const raw = await searchParams;
  const params = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, typeof value === "string" ? value : ""]));
  if (params.view !== "legacy") {
    let loaded;
    try {
      loaded = await Promise.all([
        dashboard(actor.id),
        listLeads(query, { search: params.q, stage: params.stage, country: params.country?.toUpperCase(), city: params.city, category: params.category, page: Number(params.page) || 0, due: params.due === "1" }),
        /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(params.lead || "") ? detail(params.lead) : Promise.resolve(null),
      ]);

    } catch {
      return <WorkspaceUnavailable title="Sales Engine could not be loaded" detail="Check the Business database connection and apply the latest platform migrations, then reload the workspace." />;
    }
    const [data, list, selected] = loaded;
    return <SalesEngine data={JSON.parse(JSON.stringify(data)) as DashboardData} leads={JSON.parse(JSON.stringify(list.rows))} selected={selected ? JSON.parse(JSON.stringify(selected.lead)) : null} history={selected ? JSON.parse(JSON.stringify(selected.history)) as HistoryItem[] : []} templates={templateOptions()} hasMore={list.hasMore} page={list.page} currentQuery={new URLSearchParams(params).toString()} integrations={{ google: Boolean(process.env.GOOGLE_PLACES_API_KEY), ai: Boolean(process.env.DEEPSEEK_API_KEY), paystack: Boolean(process.env.PAYSTACK_SECRET_KEY) }} appOrigin={origin()} />;
  }

  const [prospects, stats, settings, runs, countries] = await Promise.all([
    listProspects({ limit: 200 }),
    getProspectStats(),
    getOutreachSettings(),
    listRuns(8),
    listCountryRules(),
  ]);

  return (
    <><Link href="/admin/prospects" prefetch={false} className="mb-5 inline-block text-sm text-primary-strong underline">Open Sales Engine</Link><ProspectWorkbench
      prospects={prospects}
      stats={stats}
      settings={settings}
      runs={runs}
      countries={countries}
      integrations={{
        apify: Boolean(process.env.APIFY_TOKEN),
        outscraper: Boolean(process.env.OUTSCRAPER_API_KEY),
        resend: Boolean(process.env.RESEND_API_KEY),
      }}
    /></>
  );
}
