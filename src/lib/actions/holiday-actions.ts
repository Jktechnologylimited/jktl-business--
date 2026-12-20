"use server";
import { requireAdminCapability } from "@/lib/admin-session";
import { query } from "@/lib/custom/service";
import { revalidatePath } from "next/cache";
import { rate } from "@/lib/support/service";
import { sendMailPreview } from "@/lib/email";
import { currentBranding } from "@/lib/mail/service";
import { mailLayout } from "@/lib/mail/layout";
import { mailAddress } from "@/lib/mail/addresses";
import { holidayEligibility, listHolidayCampaigns, saveHoliday } from "@/lib/holidays/store";
import { holidayBody } from "@/lib/holidays/render";
import { parseHolidayInput, serializeHolidayTimestamp, type HolidayAdminData, type HolidayPreview } from "@/lib/holidays/model";
export type { HolidayAdminData, HolidayPreview } from "@/lib/holidays/model";

const schedule={timezone:'Africa/Lagos',cadence:'Daily at approximately 08:00 WAT',note:'The existing daily cron runs at 07:00 UTC (08:00 WAT). Times are earliest allowed processing times, not exact delivery promises. Only approved holiday-day submissions are allowed; no next-day catch-up. The sweep reserves up to 20 seconds after essential work for at most 25 recipients. Shared provider pacing takes at least 650 ms per additional submission; remaining budget and provider response times can leave recipients queued until the window expires.'};
function errorMessage(e: unknown) { return e instanceof Error?e.message:'The holiday settings could not be updated.'; }
function campaignIdentity(id: unknown,revision: unknown) {
  if(typeof id!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)||!Number.isSafeInteger(revision)||Number(revision)<1) throw Error('Reload the current holiday campaign.');
}
export async function getHolidayAdminData(): Promise<HolidayAdminData> {
  const admin=await requireAdminCapability('manage_communications');
  const empty: HolidayAdminData={installed:false,enabled:false,campaigns:[],authorizedAdminEmail:admin.email,eligibility:{eligible:0,notOptedIn:0,suppressed:0,ineligible:0,deduplicated:0},recentResults:[],schedule,configurationIssues:[]};
  if(!(await query("SELECT to_regclass('public.holiday_campaigns') present"))[0]?.present) return {...empty,configurationIssues:['Apply database migration 093 before managing holiday greetings.']};
  const eligibility=await holidayEligibility(query);
  const campaigns=await listHolidayCampaigns(query,eligibility.eligible);
  const enabled=Boolean((await query("SELECT enabled FROM holiday_greeting_settings WHERE id=true"))[0]?.enabled);
  const rows=await query(`SELECT id,holiday_campaign_id,recipient_email,CASE WHEN suppressed_at IS NOT NULL THEN 'SUPPRESSED' ELSE send_state END state,
  COALESCE(delivered_at,submitted_at,created_at) occurred_at,last_error FROM distribution_program_notices WHERE holiday_campaign_id IS NOT NULL ORDER BY id DESC LIMIT 50`);
  return {...empty,installed:true,enabled,campaigns,eligibility,recentResults:rows.map(r=>({id:String(r.id),campaignId:String(r.holiday_campaign_id),recipient:String(r.recipient_email).replace(/^(.).*(@.*)$/,'$1***$2'),state:String(r.state),updatedAt:serializeHolidayTimestamp(r.occurred_at),detail:r.last_error?String(r.last_error):undefined})),configurationIssues:[...(!process.env.RESEND_API_KEY?['Resend is not configured; no holiday email can be submitted.']:[]),...(!eligibility.eligible?['No registered business owners have enabled seasonal greetings and passed suppression checks.']:[])]};
}
export async function saveHolidayCampaign(raw: unknown) {
  try {
    const a=await requireAdminCapability('manage_communications');
    await saveHoliday(query,parseHolidayInput(raw),a.id);
    revalidatePath('/admin/emails/holidays');return {ok:true};
  } catch(e) {return {ok:false,error:errorMessage(e)};}
}
export async function setHolidayGlobalEnabled(enabled: boolean) {
  try {
    const a=await requireAdminCapability('manage_communications');
    if(typeof enabled!=='boolean') throw Error('Choose enabled or disabled.');
    await query(`WITH changed AS(UPDATE holiday_greeting_settings SET enabled=$1,enabled_by=$2,updated_at=now() WHERE id=true RETURNING id)
    INSERT INTO holiday_campaign_audit(actor_id,event) SELECT $2,CASE WHEN $1 THEN 'GLOBAL_ENABLED' ELSE 'GLOBAL_DISABLED' END FROM changed`,[enabled,a.id]);
    revalidatePath('/admin/emails/holidays');return {ok:true};
  } catch(e) {return {ok:false,error:errorMessage(e)};}
}
export async function setHolidayCampaignState(id: string,revision: number,action: 'approve'|'pause'|'cancel',confirmProduction=false) {
  try {
    const a=await requireAdminCapability('manage_communications');campaignIdentity(id,revision);
    if(!['approve','pause','cancel'].includes(action)) throw Error('Choose a campaign action.');
    if(action==='approve' && confirmProduction!==true) throw Error('Explicitly approve this campaign for customer sending.');
    const rows=await query(`WITH changed AS(UPDATE holiday_campaigns SET status=$3,enabled=$4,approved_by=CASE WHEN $4 THEN $5 ELSE approved_by END,
    approved_at=CASE WHEN $4 THEN now() ELSE approved_at END,revision=revision+1,updated_at=now()
    WHERE id=$1 AND revision=$2 AND(NOT $4 OR(send_date IS NOT NULL AND(send_date>(now() AT TIME ZONE 'Africa/Lagos')::date OR(send_date=(now() AT TIME ZONE 'Africa/Lagos')::date AND(now() AT TIME ZONE 'Africa/Lagos')::time<'08:00')) AND(kind<>'verified' OR date_verified))) RETURNING id)
    INSERT INTO holiday_campaign_audit(campaign_id,actor_id,event) SELECT id,$5,$6 FROM changed RETURNING id`,[id,revision,action==='approve'?'APPROVED':action==='pause'?'PAUSED':'CANCELLED',action==='approve',a.id,action==='approve'?'EXPLICIT_CUSTOMER_SEND_APPROVED':action.toUpperCase()]);
    if(!rows.length) throw Error('Reload this campaign, confirm the Nigerian observance date if required, and approve before 08:00 WAT on its date or choose a future date.');
    revalidatePath('/admin/emails/holidays');return {ok:true};
  } catch(e) {return {ok:false,error:errorMessage(e)};}
}
export async function previewHolidayCampaign(raw: unknown): Promise<HolidayPreview> {
  await requireAdminCapability('manage_communications');
  const input=parseHolidayInput(raw),body=holidayBody(input.message,'Sample business');
  const rendered=mailLayout({title:input.subject,bodyHtml:body.html,text:body.text,category:'seasonal',branding:await currentBranding(),preferencesUrl:'https://business.jktl.com.ng/business/email-preferences'});
  return {...rendered,subject:input.subject};
}
export async function sendHolidayTest(id: string) {
  try {
    const a=await requireAdminCapability('manage_communications');campaignIdentity(id,1);
    const address=mailAddress(a.email);if(!address) throw Error('Your administrator account needs a valid email address.');
    await rate('holiday-test:'+a.id,5);
    const c=(await query('SELECT * FROM holiday_campaigns WHERE id=$1',[id]))[0];if(!c) throw Error('Save the holiday campaign first.');
    const body=holidayBody(String(c.message),'Administrator preview');
    const rendered=mailLayout({title:String(c.subject),bodyHtml:body.html,text:body.text,category:'seasonal',branding:await currentBranding(),preferencesUrl:'https://business.jktl.com.ng/business/email-preferences'});
    // Destination comes exclusively from the authenticated administrator, never input.
    const result=await sendMailPreview(address,rendered,String(c.subject));
    await query('INSERT INTO holiday_campaign_audit(campaign_id,actor_id,event) VALUES($1,$2,$3)',[id,a.id,result.ok?'ADMIN_TEST_PROVIDER_ACCEPTED':'ADMIN_TEST_FAILED_OR_UNKNOWN']);
    return result;
  } catch(e) {return {ok:false,error:errorMessage(e)};}
}
