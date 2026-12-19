import { isDeepSeekConfigured } from "@/lib/deepseek";
import { SalesEngine } from "./dashboard";
import { WorkspaceUnavailable } from "@/components/admin/workspace-unavailable";
import { dashboard, detail, query, origin } from "@/lib/sales/service";
import { listLeads } from "@/lib/sales/store";
import { templateOptions, type DashboardData, type HistoryItem } from "@/lib/sales/model";
import { can } from "@/lib/admin-permissions";
import type { AdminUser } from "@/lib/db/admin-auth";

/** Both routes use the same records, permission checks, forms and actions. */
export async function SalesWorkspace({ actor, params, queueOnly = false }: { actor: AdminUser; params: Record<string, string>; queueOnly?: boolean }) {
  let loaded;
  try {
    loaded = await Promise.all([
      dashboard(actor.id),
      listLeads(query, { actor: actor.id, search: params.q, stage: params.stage, outreach: params.outreach, country: params.country?.toUpperCase(), city: params.city, category: params.category, page: Number(params.page) || 0, due: params.due === "1" }),
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(params.lead || "") ? detail(params.lead, actor.id) : Promise.resolve(null),
    ]);
  } catch {
    return <WorkspaceUnavailable title="Sales Engine could not be loaded" detail="Check your lead access and the latest Business database migrations, then reload the workspace." />;
  }
  const [data, list, selected] = loaded;
  return <SalesEngine data={JSON.parse(JSON.stringify(data)) as DashboardData} leads={JSON.parse(JSON.stringify(list.rows))} selected={selected ? JSON.parse(JSON.stringify(selected.lead)) : null} history={selected ? JSON.parse(JSON.stringify(selected.history)) as HistoryItem[] : []} templates={templateOptions()} hasMore={list.hasMore} page={list.page} currentQuery={new URLSearchParams(params).toString()} integrations={{ google: Boolean(process.env.GOOGLE_PLACES_API_KEY), ai: isDeepSeekConfigured(), paystack: Boolean(process.env.PAYSTACK_SECRET_KEY) }} appOrigin={origin()} access={{ actorId: actor.id, founder: can(actor.role, "run_lead_engine", actor.permissions), review: can(actor.role, "review_sales_leads", actor.permissions) }} queueOnly={queueOnly}/>;
}
