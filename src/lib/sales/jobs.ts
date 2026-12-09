import "server-only";
import { activePreparer } from "./authority";
import { randomUUID } from "node:crypto";
import { chatComplete, isDeepSeekConfigured } from "@/lib/deepseek";
import { aiUsageCostKobo } from "@/lib/ai/pricing";
import { sendInvitationForOwner } from "@/lib/client-websites/service";
import { getLead, reserveAiCall, addEvent, activeOwner } from "./store";
import { buildDemo } from "./model";
import { query, activateSalesHandover, logUsage } from "./service";
import { applyAssistedCopy, contentPrompt } from "./content";
import { SALES_ENGINE_ENABLED } from "./availability";

export async function runSalesJobs(maximum = 3, budgetMs = 20000, onlyProspect?: string, onlyKind?: "demo") {
  const end = Date.now() + Math.max(0, Math.min(35000, budgetMs));
  let done = 0, failed = 0;
  for (let index = 0; index < Math.min(3, Math.max(1, maximum)) && Date.now() < end - 1500; index++) {
    const lease = randomUUID();
    const job = (await query(`WITH target AS(SELECT j.id FROM sales_jobs j JOIN sales_leads s ON s.prospect_id=j.prospect_id JOIN prospects p ON p.id=s.prospect_id JOIN admin_users a ON a.id=s.created_by LEFT JOIN client_website_drafts d ON d.id=s.handover_draft_id WHERE ((j.status='pending' AND j.available_at<=now()) OR (j.status='running' AND j.lease_until<now())) AND j.attempts<3 AND p.suppressed=false AND s.stage<>'not_interested' AND ((j.kind='demo' AND s.outreach_status='preparing' AND ${activePreparer('s.prepared_by')}) OR (j.kind<>'demo' AND ${activeOwner('d.created_by')}))
      AND ($4::boolean OR j.kind<>'demo') AND ($2::uuid IS NULL OR j.prospect_id=$2) AND ($3::text IS NULL OR j.kind=$3) AND ((j.kind='demo' AND s.handover_draft_id IS NULL) OR (j.kind='invite' AND d.state IN('DRAFT','INVITED') AND EXISTS(SELECT 1 FROM sales_orders o WHERE o.prospect_id=s.prospect_id AND o.status='paid' AND o.risk_hold=false)) OR (j.kind='activate' AND d.state='CLAIMED'))
      ORDER BY CASE j.kind WHEN 'activate' THEN 0 WHEN 'invite' THEN 1 ELSE 2 END,j.available_at,j.id FOR UPDATE OF j SKIP LOCKED LIMIT 1)
      UPDATE sales_jobs j SET status='running',lease_id=$1,lease_until=now()+interval '2 minutes',attempts=attempts+1,updated_at=now() WHERE id IN(SELECT id FROM target) RETURNING j.*`, [lease, onlyProspect || null, onlyKind || null, SALES_ENGINE_ENABLED]))[0];
    if (!job) break;
    try {
      const lead = await getLead(query, String(job.prospect_id));
      if (!lead) throw Error("LEAD_UNAVAILABLE");
      if (job.kind === "demo" && (!lead.demo_public_id || (job.use_ai && lead.generation_mode !== "ai_assisted"))) {
        let doc = buildDemo(lead), mode = "template";
        if (job.use_ai) {
          if (isDeepSeekConfigured() && await reserveAiCall(query)) {
            const result = await chatComplete(contentPrompt(lead, doc));
            const edited = applyAssistedCopy(doc, result);
            await logUsage({ actor: lead.created_by, lead: lead.id, provider: "deepseek", operation: "demo_copy", outcome: edited ? "accepted" : "template_fallback", ...(result.ok ? { model: result.model, inputTokens: result.usage.inputTokens, cached: result.usage.cachedInputTokens, output: result.usage.outputTokens, estimate: aiUsageCostKobo(result.usage) } : {}) });
            if (edited) { doc = edited; mode = "ai_assisted"; }
          } else await addEvent(query, lead.created_by, lead.id, "AI_SKIPPED", { reason: "not_configured_or_daily_cap" });
        }
        // Claim the lead version before publishing copy. Concurrent owner
        // approval or contact edits must not accept an older generation result.
        const rows = await query(`WITH changed AS(UPDATE sales_leads s SET content_version=content_version+1,reviewed_at=NULL,reviewed_by=NULL,reviewed_content_version=NULL,stage=CASE WHEN stage IN('new','qualified') THEN 'demo_generated' ELSE stage END,version=version+1,updated_at=now()
          WHERE prospect_id=$1 AND version=$7 AND handover_draft_id IS NULL AND outreach_status='preparing' AND ${activePreparer('s.prepared_by')} AND stage NOT IN('not_interested','converted')
          AND NOT EXISTS(SELECT 1 FROM prospects p WHERE p.id=$1 AND p.suppressed)
          AND EXISTS(SELECT 1 FROM sales_jobs j WHERE j.id=$5 AND j.lease_id=$6 AND j.status='running' AND j.lease_until>now())
          RETURNING prospect_id),
          added AS(INSERT INTO sales_demos(prospect_id,template_id,document,generation_mode) SELECT prospect_id,$2,$3::jsonb,$4 FROM changed
          ON CONFLICT(prospect_id) DO UPDATE SET template_id=EXCLUDED.template_id,document=EXCLUDED.document,generation_mode=EXCLUDED.generation_mode,
            public_id=CASE WHEN sales_demos.expires_at<=now() THEN gen_random_uuid() ELSE sales_demos.public_id END,expires_at=GREATEST(sales_demos.expires_at,now()+interval '14 days') RETURNING prospect_id),
          logged AS(INSERT INTO sales_events(prospect_id,kind,detail) SELECT prospect_id,'DEMO_GENERATED',jsonb_build_object('mode',$4::text,'template',$2::text) FROM added) SELECT prospect_id FROM added`, [lead.id, lead.template_id, JSON.stringify(doc), mode, job.id, lease, lead.version]);
        if (!rows[0]) throw Error("LEAD_CHANGED");
      } else if (job.kind === "invite") {
        const row = (await query(`SELECT d.id,d.created_by,d.revision,d.state,d.invite_delivery,s.ownership_verified_at,s.demo_approved_at FROM client_website_drafts d JOIN sales_leads s ON s.handover_draft_id=d.id WHERE s.prospect_id=$1`, [lead.id]))[0];
        if (!row || !row.ownership_verified_at || !row.demo_approved_at || lead.consent !== "granted") throw Error("OWNER_UNCONFIRMED");
        if (row.state === "DRAFT") await sendInvitationForOwner(String(row.created_by), String(row.id), Number(row.revision));
        else if (row.invite_delivery !== "ACCEPTED") throw Error("INVITATION_REVIEW_REQUIRED");
      } else if (job.kind === "activate") {
        if (!lead.handover_draft_id) throw Error("HANDOVER_UNAVAILABLE");
        const result = await activateSalesHandover(lead.handover_draft_id);
        if (result?.review) throw Error("ACTIVATION_REVIEW_REQUIRED");
      }
      await query(`UPDATE sales_jobs SET status='done',lease_id=NULL,lease_until=NULL,error='',updated_at=now() WHERE id=$1 AND lease_id=$2 AND status='running'`, [job.id, lease]);
      done++;
    } catch (error) {
      const review = error instanceof Error && /REVIEW_REQUIRED/.test(error.message);
      await query(`UPDATE sales_jobs SET status=CASE WHEN attempts>=3 OR $3::boolean THEN 'failed' ELSE 'pending' END,available_at=now()+interval '5 minutes',lease_id=NULL,lease_until=NULL,error=$4,updated_at=now() WHERE id=$1 AND lease_id=$2`, [job.id, lease, review, review ? "Owner review required. Check invitation delivery or an existing subscription before retrying." : "Processing did not finish. The saved job will retry at most three times; check the lead details and integration settings."]);
      failed++;
    }
  }
  await query(`UPDATE sales_jobs SET status='failed',error='Retry limit reached. Review before retrying.',lease_id=NULL,lease_until=NULL WHERE status='running' AND lease_until<now() AND attempts>=3`, []);
  return { done, failed };
}
export async function runSalesOrderJobs(reference: string) {
  if (!/^jktl_sales_[a-f0-9]{32}$/.test(reference)) return;
  const row = (await query(`SELECT prospect_id FROM sales_orders WHERE reference=$1 AND status='paid' AND risk_hold=false`, [reference]))[0];
  if (row) return runSalesJobs(2, 15000, String(row.prospect_id));
}
