import "server-only";
import { query } from "@/lib/custom/service";
import { flushProgramNotices } from "@/lib/distribution/notifications";
import { enqueueHolidayNotices } from "./store";
import { recoverHolidaySubmissions } from "./delivery";

/** Called after billing/renewals by the existing daily sweep. No new schedule. */
export async function runHolidayGreetings(budgetMs=20000,limit=25) {
  if(!Number.isInteger(limit)||limit<1||limit>50||!Number.isFinite(budgetMs)||budgetMs<0) throw Error('Invalid holiday batch.');
  const started=Date.now();
  const installed=(await query("SELECT to_regclass('public.holiday_campaigns') present"))[0]?.present;
  if(!installed) return {configured:false,queued:0,delivered:0,failed:0,reason:'Apply migration 093.'};
  await recoverHolidaySubmissions(query);
  // Expired queued greetings consume their durable recipient slot and never send late.
  await query(`WITH expired AS(UPDATE distribution_program_notices n SET suppressed_at=now(),lease_until=NULL,last_error='HOLIDAY_WINDOW_EXPIRED'
  FROM holiday_campaigns c WHERE c.id=n.holiday_campaign_id AND n.send_state='QUEUED' AND n.suppressed_at IS NULL
  AND c.send_date<(now() AT TIME ZONE 'Africa/Lagos')::date RETURNING n.*)
  INSERT INTO email_send_history(attempt_key,recipient,subject,category,provider_state,error_code)
  SELECT 'holiday-notice-'||id,recipient_email,subject,'seasonal','SUPPRESSED','HOLIDAY_WINDOW_EXPIRED' FROM expired ON CONFLICT(attempt_key) DO NOTHING`);
  const enabled=(await query("SELECT enabled FROM holiday_greeting_settings WHERE id=true"))[0]?.enabled;
  if(!enabled || !process.env.RESEND_API_KEY || budgetMs<1000) return {configured:Boolean(process.env.RESEND_API_KEY),queued:0,delivered:0,failed:0,reason:!enabled?'Globally disabled':!process.env.RESEND_API_KEY?'Resend unavailable':'Budget reserved for essential work'};
  const queued=await enqueueHolidayNotices(query,limit);
  const result=await flushProgramNotices({holidayOnly:true,limit,budgetMs:Math.max(0,budgetMs-(Date.now()-started))});
  return {...result,queued:queued.length};
}
