/** SQL counterparts of admin-permissions: enforce fresh team access in writes,
 * jobs and reads, including revocation between a page render and an action. */
const active = "a.disabled_at IS NULL AND a.staff_revoked_at IS NULL";
export const activeReviewer = (actor: string) => `EXISTS(SELECT 1 FROM admin_users a WHERE a.id=${actor} AND a.role IN('owner','executive_associate') AND ${active})`;
export const activePreparer = (actor: string) => `EXISTS(SELECT 1 FROM admin_users a WHERE a.id=${actor} AND ${active} AND (a.role IN('owner','executive_associate') OR (a.role='growth_gaming_lead' AND COALESCE(a.permission_overrides->>'growth_leads','true')='true') OR (a.role IN('support','affiliate_manager','writer','editor') AND a.permission_overrides->>'prepare_sales_leads'='true')))`;
export const visibleLead = (actor: string, alias = "s") => `(${activeReviewer(actor)} OR (${activePreparer(actor)} AND (${alias}.created_by=${actor} OR ${alias}.prepared_by=${actor})))`;
export const editableLead = (actor: string, alias = "s") => `(${visibleLead(actor, alias)} AND ${alias}.outreach_status='preparing' AND NOT EXISTS(SELECT 1 FROM sales_outreach_attempts t WHERE t.prospect_id=${alias}.prospect_id AND (t.state='in_progress' OR t.state='reserved' AND t.reserved_until>now())))`;
export const assignedFounder = (actor: string, alias = "s") => `(${alias}.assigned_to=${actor} AND ${alias}.reviewed_at IS NOT NULL AND ${alias}.reviewed_content_version=${alias}.content_version AND EXISTS(SELECT 1 FROM admin_users a WHERE a.id=${actor} AND a.role='owner' AND ${active}))`;
