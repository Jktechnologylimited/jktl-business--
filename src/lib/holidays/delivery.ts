import "server-only";
import type { Query } from "@/lib/domains/model";
import type { sendAdminComposedEmail } from "@/lib/email";
import { can, normaliseRole } from "@/lib/admin-permissions";
import { paceSubmission } from "@/lib/mail/composed-delivery";
import { HOLIDAY_OWNERS } from "./store";
import { holidayBody } from "./render";

export async function recoverHolidaySubmissions(q: Query) {
  await q(`UPDATE distribution_program_notices n SET send_state=CASE WHEN h.provider_state='ACCEPTED' THEN 'ACCEPTED' WHEN h.provider_state IN('FAILED','SUPPRESSED') THEN 'FAILED' ELSE 'UNKNOWN' END,
  delivered_at=CASE WHEN h.provider_state='ACCEPTED' THEN COALESCE(n.delivered_at,now()) ELSE n.delivered_at END,
  provider_message_id=COALESCE(n.provider_message_id,h.provider_message_id),lease_until=NULL,
  suppressed_at=CASE WHEN h.provider_state='SUPPRESSED' THEN now() ELSE n.suppressed_at END,
  last_error=CASE WHEN h.provider_state='ACCEPTED' THEN NULL WHEN h.provider_state IN('FAILED','SUPPRESSED') THEN h.provider_state ELSE 'SUBMISSION_UNCONFIRMED' END
  FROM(SELECT n.id,h.provider_state,h.provider_message_id FROM distribution_program_notices n LEFT JOIN email_send_history h ON h.attempt_key='holiday-notice-'||n.id::text
  WHERE n.holiday_campaign_id IS NOT NULL AND n.send_state='SUBMITTING' AND n.lease_until<now()) h WHERE n.id=h.id`,[]);
}
/** Same existing queue, pacing, sender and provider history as composed mail. */
export async function deliverHolidayNotice(q: Query,n: Record<string,unknown>,send: typeof sendAdminComposedEmail) {
  const reject=async(code: string)=>{
    await q(`WITH changed AS(UPDATE distribution_program_notices SET suppressed_at=now(),last_error=$2,lease_until=NULL WHERE id=$1 AND send_state='QUEUED' RETURNING *)
    INSERT INTO email_send_history(attempt_key,recipient,subject,category,provider_state,error_code)
    SELECT 'holiday-notice-'||id,recipient_email,subject,'seasonal','SUPPRESSED',$2 FROM changed ON CONFLICT(attempt_key) DO NOTHING`,[n.id,code]);
    return {accepted:false,failed:false};
  };
  // Recheck approval and consent after pacing and immediately before submission.
  await paceSubmission();
  const campaign=(await q(`SELECT c.*,a.role,a.permission_overrides,a.disabled_at,a.staff_revoked_at,s.enabled global_enabled,
   (c.send_date=(now() AT TIME ZONE 'Africa/Lagos')::date AND c.send_time<=(now() AT TIME ZONE 'Africa/Lagos')::time) due
   FROM holiday_campaigns c JOIN holiday_greeting_settings s ON s.id=true LEFT JOIN admin_users a ON a.id=c.approved_by WHERE c.id=$1`,[n.holiday_campaign_id]))[0];
  if(!campaign || !campaign.global_enabled || !campaign.enabled || campaign.status!=='APPROVED' || !campaign.approved_at ||
    campaign.disabled_at || campaign.staff_revoked_at || !campaign.role || !can(normaliseRole(String(campaign.role)),"manage_communications",campaign.permission_overrides as Record<string,boolean>) ||
    (campaign.kind==='verified'&&!campaign.date_verified)) return reject('CAMPAIGN_NOT_APPROVED');
  if(!campaign.due) return reject('OUTSIDE_APPROVED_DAY');
  if(Number(n.holiday_revision)!==Number(campaign.revision)) return reject('CAMPAIGN_REVISION_CHANGED');
  if(!(await q(`${HOLIDAY_OWNERS} SELECT 1 FROM eligible WHERE email=lower($1)`,[n.recipient_email])).length) return reject('CONSENT_OR_ACCOUNT_INELIGIBLE');
  const claimed=await q(`UPDATE distribution_program_notices n SET send_state='SUBMITTING',submitted_at=now()
  FROM holiday_campaigns c,holiday_greeting_settings s WHERE n.id=$1 AND n.send_state='QUEUED' AND n.suppressed_at IS NULL
  AND c.id=n.holiday_campaign_id AND c.revision=n.holiday_revision AND c.enabled AND c.status='APPROVED' AND s.id=true AND s.enabled
  AND c.send_date=(now() AT TIME ZONE 'Africa/Lagos')::date AND c.send_time<=(now() AT TIME ZONE 'Africa/Lagos')::time RETURNING n.id`,[n.id]);
  if(!claimed.length) return {accepted:false,failed:false};
  try {
    const body=holidayBody(String(n.detail));
    const result=await send({to:String(n.recipient_email),subject:String(n.subject),bodyHtml:body.html,text:body.text,category:'seasonal',key:'holiday-notice-'+n.id});
    if(result.ok){
      await q("UPDATE distribution_program_notices SET send_state='ACCEPTED',delivered_at=now(),provider_message_id=$2,last_error=NULL,lease_until=NULL WHERE id=$1",[n.id,result.providerId||null]);
      return {accepted:true,failed:false};
    }
    const suppressed=!result.uncertain && result.error==='Marketing preferences prevent this send.';
    await q("UPDATE distribution_program_notices SET send_state=$2,last_error=$3,lease_until=NULL,suppressed_at=CASE WHEN $4 THEN now() ELSE suppressed_at END WHERE id=$1 AND delivered_at IS NULL",
      [n.id,result.uncertain?'UNKNOWN':'FAILED',result.uncertain?'SUBMISSION_UNCONFIRMED':suppressed?'CONSENT_CHANGED':'PROVIDER_REJECTED_OR_CONFIGURATION',suppressed]);
    return {accepted:false,failed:!suppressed};
  } catch {
    // Once claimed, a crash may follow provider acceptance. Never blind retry.
    await q("UPDATE distribution_program_notices SET send_state='UNKNOWN',last_error='SUBMISSION_UNCONFIRMED',lease_until=NULL WHERE id=$1 AND delivered_at IS NULL",[n.id]);
    return {accepted:false,failed:true};
  }
}
