import type { Query } from "@/lib/domains/model";
import type { HolidayCampaign, HolidayEligibility, HolidayInput } from "./model";
import { canonicalHolidayDate } from "./model";
/** Account owners only. Prospect records are consulted only for opt-outs. */
export const HOLIDAY_OWNERS = `WITH owners AS (
 SELECT lower(trim(u.email)) email,o.name business_name,
 (m.active AND m.role='owner' AND COALESCE(o.slug,'')<>'demo'
 AND COALESCE(to_jsonb(o)->>'is_demo','false')<>'true'
 AND (NOT o.is_prospect OR o.claimed_at IS NOT NULL)
 AND to_jsonb(o)->>'deleted_at' IS NULL AND to_jsonb(o)->>'disabled_at' IS NULL
 AND to_jsonb(u)->>'deleted_at' IS NULL AND to_jsonb(u)->>'disabled_at' IS NULL
 AND u.password_hash<>'' AND trim(u.email) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') valid,
 COALESCE(p.seasonal_opt_in,false) opted,
 (COALESCE(p.marketing_suppressed,false) OR EXISTS(SELECT 1 FROM prospects x WHERE lower(x.email)=lower(trim(u.email)) AND(x.suppressed=true OR x.status='suppressed'))) suppressed
 FROM organization_members m JOIN users u ON u.id=m.user_id JOIN organizations o ON o.id=m.organization_id
 LEFT JOIN email_preferences p ON p.email=lower(trim(u.email)) WHERE m.role='owner'
), eligible AS (SELECT email,min(business_name) business_name FROM owners WHERE valid AND opted AND NOT suppressed GROUP BY email)`;
export async function holidayEligibility(q: Query): Promise<HolidayEligibility> {
  const r=(await q(`${HOLIDAY_OWNERS} SELECT
  (SELECT count(*)::int FROM eligible) eligible,
  count(DISTINCT email) FILTER(WHERE valid AND NOT opted AND NOT suppressed)::int not_opted_in,
  count(DISTINCT email) FILTER(WHERE valid AND suppressed)::int suppressed,
  count(*) FILTER(WHERE NOT valid)::int ineligible,
  (count(*) FILTER(WHERE valid AND opted AND NOT suppressed)-count(DISTINCT email) FILTER(WHERE valid AND opted AND NOT suppressed))::int deduplicated FROM owners`,[]))[0];
  return {eligible:Number(r?.eligible||0),notOptedIn:Number(r?.not_opted_in||0),suppressed:Number(r?.suppressed||0),ineligible:Number(r?.ineligible||0),deduplicated:Number(r?.deduplicated||0)};
}
export function campaignRow(r: Record<string,unknown>, eligible=0): HolidayCampaign {
  return {id:String(r.id),occasionKey:String(r.occasion_key),name:String(r.name),kind:r.kind as HolidayCampaign['kind'],year:Number(r.calendar_year),sendDate:canonicalHolidayDate(Object.prototype.hasOwnProperty.call(r,'canonical_send_date')?r.canonical_send_date:r.send_date),sendTime:String(r.send_time).slice(0,5),dateVerified:Boolean(r.date_verified),subject:String(r.subject),message:String(r.message),enabled:Boolean(r.enabled),status:r.status as HolidayCampaign['status'],revision:Number(r.revision),counts:{eligible,queued:Number(r.queued||0),accepted:Number(r.accepted||0),failed:Number(r.failed||0),unknown:Number(r.unknown||0),suppressed:Number(r.suppressed||0)}};
}
export async function listHolidayCampaigns(q: Query, eligible=0) {
  const rows=await q(`SELECT c.*,c.send_date::text AS canonical_send_date,counts.* FROM holiday_campaigns c LEFT JOIN LATERAL (
  SELECT count(*) FILTER(WHERE suppressed_at IS NULL AND send_state IN('QUEUED','SUBMITTING'))::int queued,
  count(*) FILTER(WHERE send_state='ACCEPTED')::int accepted,
  count(*) FILTER(WHERE suppressed_at IS NULL AND send_state='FAILED')::int failed,
  count(*) FILTER(WHERE send_state='UNKNOWN')::int unknown,
  count(*) FILTER(WHERE suppressed_at IS NOT NULL)::int suppressed
  FROM distribution_program_notices n WHERE n.holiday_campaign_id=c.id) counts ON true ORDER BY c.calendar_year DESC,c.send_date NULLS LAST,c.name LIMIT 100`,[]);
  return rows.map(r=>campaignRow(r,eligible));
}
export async function saveHoliday(q: Query, input: HolidayInput, actor: string) {
  const args=[input.occasionKey,input.name,input.kind,input.year,input.sendDate||null,input.sendTime,input.dateVerified,input.subject,input.message,actor];
  const rows= input.id ? await q(`WITH changed AS(UPDATE holiday_campaigns SET occasion_key=$1,name=$2,kind=$3,calendar_year=$4,send_date=$5,send_time=$6,date_verified=$7,subject=$8,message=$9,enabled=false,status='DRAFT',approved_by=NULL,approved_at=NULL,revision=revision+1,updated_at=now()
  WHERE id=$11 AND revision=$12 AND occasion_key=$1 AND calendar_year=$4 RETURNING id)
  INSERT INTO holiday_campaign_audit(campaign_id,actor_id,event) SELECT id,$10,'EDITED_REAPPROVAL_REQUIRED' FROM changed RETURNING campaign_id`,[...args,input.id,input.revision]) : await q(`WITH changed AS(INSERT INTO holiday_campaigns(occasion_key,name,kind,calendar_year,send_date,send_time,date_verified,subject,message,created_by)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(occasion_key,calendar_year) DO NOTHING RETURNING id)
  INSERT INTO holiday_campaign_audit(campaign_id,actor_id,event) SELECT id,$10,'CREATED_DISABLED' FROM changed RETURNING campaign_id`,args);
  if(!rows.length) throw Error("The campaign changed or already exists. Reload before saving. Keep the occasion identifier and year when editing.");
}
export async function enqueueHolidayNotices(q: Query, limit: number) {
  return q(`${HOLIDAY_OWNERS}, due AS(SELECT c.* FROM holiday_campaigns c JOIN holiday_greeting_settings s ON s.id=true AND s.enabled=true
  WHERE c.enabled AND c.status='APPROVED' AND c.approved_at IS NOT NULL AND(c.kind<>'verified' OR c.date_verified)
  AND c.send_date=(now() AT TIME ZONE 'Africa/Lagos')::date AND c.send_time<=(now() AT TIME ZONE 'Africa/Lagos')::time),
  candidates AS(SELECT c.*,e.email,e.business_name FROM due c CROSS JOIN eligible e
  LEFT JOIN distribution_program_notices old ON old.holiday_occasion_key=c.occasion_key AND old.holiday_year=c.calendar_year AND lower(old.recipient_email)=e.email
  WHERE old.id IS NULL OR(old.send_state='QUEUED' AND old.submitted_at IS NULL AND old.holiday_revision<>c.revision)
  ORDER BY c.send_date,c.id,e.email LIMIT $1)
  INSERT INTO distribution_program_notices(event_key,subject,detail,path,recipient_email,category,push_delivered_at,holiday_campaign_id,holiday_occasion_key,holiday_year,holiday_revision)
  SELECT 'holiday-'||occasion_key||'-'||calendar_year||'-'||email,subject,replace(message,'{{businessName}}',business_name),'/business/email-preferences',email,'seasonal',now(),id,occasion_key,calendar_year,revision FROM candidates
  ON CONFLICT(holiday_occasion_key,holiday_year,lower(recipient_email)) WHERE holiday_campaign_id IS NOT NULL
  DO UPDATE SET subject=excluded.subject,detail=excluded.detail,holiday_revision=excluded.holiday_revision,lease_until=NULL
  WHERE distribution_program_notices.send_state='QUEUED' AND distribution_program_notices.submitted_at IS NULL RETURNING id`,[limit]);
}
