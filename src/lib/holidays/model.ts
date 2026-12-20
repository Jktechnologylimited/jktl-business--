export type HolidayKind = "fixed" | "easter" | "verified" | "custom";
export type HolidayState = "DRAFT" | "APPROVED" | "PAUSED" | "CANCELLED";
export type HolidayCounts = { eligible: number; queued: number; accepted: number; failed: number; unknown: number; suppressed: number };
export type HolidayCampaign = {
  id: string; occasionKey: string; name: string; kind: HolidayKind; year: number;
  sendDate: string; sendTime: string; dateVerified: boolean; subject: string; message: string;
  enabled: boolean; status: HolidayState; revision: number; counts: HolidayCounts;
};
export type HolidayInput = Omit<HolidayCampaign, "id" | "enabled" | "status" | "counts"> & { id?: string };
export type HolidayPreview = { html: string; text: string; subject: string; replyTo?: string };
export type HolidayEligibility = { eligible: number; notOptedIn: number; suppressed: number; ineligible: number; deduplicated: number };
export type HolidayAdminData = {
  installed: boolean; enabled: boolean; campaigns: HolidayCampaign[];
  authorizedAdminEmail: string; eligibility: HolidayEligibility;
  recentResults: {id: string; campaignId: string; recipient: string; state: string; updatedAt: string; detail?: string}[];
  schedule: {timezone: string; cadence: string; note: string}; configurationIssues: string[];
};

const calendarDatePattern = /^\d{4}-\d{2}-\d{2}$/;
const timestampPattern = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

/** A PostgreSQL DATE is a calendar value, not an instant to shift into Lagos.
 * Queries return DATE::text. The Date fallback follows pg's DATE parser, which
 * constructs a Date at local midnight from the original year/month/day. */
export function canonicalHolidayDate(value: unknown): string {
  let date: string;
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) return "";
    date = `${String(value.getFullYear()).padStart(4, "0")}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  } else if (typeof value === "string") {
    if (!calendarDatePattern.test(value) && (!timestampPattern.test(value) || !Number.isFinite(Date.parse(value)))) return "";
    date = value.slice(0, 10);
  } else return "";
  if (!calendarDatePattern.test(date) || date.startsWith("0000")) return "";
  const parsed = new Date(`${date}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : "";
}

/** History timestamps are instants; unlike DATE values they are shown in WAT. */
export function serializeHolidayTimestamp(value: unknown): string {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : "";
  if (typeof value !== "string" || !timestampPattern.test(value) || !canonicalHolidayDate(value)) return "";
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : "";
}
export function formatHolidayDate(value: unknown): string {
  const date = canonicalHolidayDate(value);
  return date ? new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)) : "Date not confirmed";
}
export function formatHolidayTimestamp(value: unknown): string {
  const timestamp = serializeHolidayTimestamp(value);
  return timestamp ? new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp)) + " WAT" : "Date unavailable";
}
export const HOLIDAY_DEFAULTS: Array<Pick<HolidayCampaign,"occasionKey"|"name"|"kind"|"subject"|"message">> = [
  { occasionKey:"new-year",name:"New Year's Day",kind:"fixed",subject:"Happy New Year from JKTL Business!",message:"Hello {{businessName}},\n\nHappy New Year! Thank you for being part of JKTL Business. We wish you and your business a year of progress, new opportunities and lasting success.\n\nWarm regards," },
  { occasionKey:"christmas",name:"Christmas Day",kind:"fixed",subject:"Season's greetings from JKTL Business!",message:"Hello {{businessName}},\n\nTo everyone celebrating Christmas, we wish you a joyful celebration. Thank you for being part of JKTL Business. We appreciate the opportunity to support your business.\n\nWarm wishes," },
  { occasionKey:"easter",name:"Easter Sunday",kind:"easter",subject:"Happy Easter from JKTL Business!",message:"Hello {{businessName}},\n\nTo everyone celebrating Easter, we wish you a peaceful and pleasant celebration. Thank you for being part of JKTL Business.\n\nWarm wishes," },
  { occasionKey:"eid-al-fitr",name:"Eid al-Fitr",kind:"verified",subject:"Eid al-Fitr greetings from JKTL Business!",message:"Hello {{businessName}},\n\nTo everyone celebrating Eid al-Fitr, Eid Mubarak. We wish you a peaceful and joyful celebration, and thank you for being part of JKTL Business.\n\nWarm wishes," },
  { occasionKey:"eid-al-adha",name:"Eid al-Adha",kind:"verified",subject:"Eid al-Adha greetings from JKTL Business!",message:"Hello {{businessName}},\n\nTo everyone celebrating Eid al-Adha, Eid Mubarak. We wish you a peaceful and joyful celebration, and thank you for being part of JKTL Business.\n\nWarm wishes," },
];
export function lagosDate(now = new Date()) { return new Intl.DateTimeFormat("en-CA", { timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit" }).format(now); }
export function lagosYear(now = new Date()) { return Number(lagosDate(now).slice(0,4)); }
export function holidayDate(key: string, year: number): string {
  if (!Number.isInteger(year) || year < 2026 || year > 2199) throw Error("Choose a calendar year between 2026 and 2199.");
  if (key === "new-year") return `${year}-01-01`;
  if (key === "christmas") return `${year}-12-25`;
  if (key !== "easter") return "";
  // Gregorian computus: the published Western Easter Sunday date, not an estimate.
  const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4,
    f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,
    i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),
    month=Math.floor((h+l-7*m+114)/31),day=(h+l-7*m+114)%31+1;
  return `${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
}
export function holidayWindow(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error("Choose a valid date and Lagos sending time.");
  const start = new Date(`${date}T${time}:00+01:00`);
  if (!Number.isFinite(start.getTime()) || lagosDate(start)!==date) throw Error("Choose a valid holiday date.");
  const end = new Date(`${date}T00:00:00+01:00`);end.setUTCDate(end.getUTCDate()+1);
  return { startsAt:start.toISOString(),endsAt:end.toISOString() };
}
export function parseHolidayInput(raw: unknown): HolidayInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("Check the holiday settings.");
  const p=raw as Record<string,unknown>;
  const text=(key:string,min:number,max:number)=>{const value=p[key];if(typeof value!=="string"||value.trim().length<min||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))throw Error("Check the holiday "+key+".");return value.trim();};
  const occasionKey=text("occasionKey",3,60);if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(occasionKey))throw Error("Use a short holiday identifier with lowercase letters, numbers and hyphens.");
  const year=Number(p.year);holidayDate("custom",year);
  const kind=String(p.kind) as HolidayKind;if(!["fixed","easter","verified","custom"].includes(kind))throw Error("Choose a holiday date type.");
  const known=HOLIDAY_DEFAULTS.find(d=>d.occasionKey===occasionKey);if(known&&known.kind!==kind)throw Error("Keep the required date verification type for this holiday.");
  const prescribed=holidayDate(occasionKey,year);
  const sendDate=typeof p.sendDate==="string"?p.sendDate.trim():"";
  if(prescribed&&sendDate!==prescribed)throw Error("Fixed and Easter dates are calculated for the chosen year.");
  const sendTime=text("sendTime",5,5);if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(sendTime)||sendTime>"08:00")throw Error("Choose a Lagos time at or before 08:00; the existing daily sweep processes at approximately 08:00 WAT.");if(sendDate){holidayWindow(sendDate,sendTime);if(Number(sendDate.slice(0,4))!==year)throw Error("The holiday date must match its calendar year.");}else if(kind!=="verified")throw Error("Choose a holiday date.");
  if(typeof p.dateVerified!=="boolean")throw Error("Confirm the date verification setting.");
  const subject=text("subject",3,160);if(/[\r\n]/.test(subject))throw Error("Use a single-line email subject.");
  const revision=Number(p.revision);if(!Number.isSafeInteger(revision)||revision<0)throw Error("Reload the holiday campaign before saving.");
  const id=p.id;if(id!==undefined&&(typeof id!=="string"||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)))throw Error("Choose a valid holiday campaign.");
  return {id:id as string|undefined,occasionKey,name:text("name",3,100),kind,year,sendDate,sendTime,dateVerified:p.dateVerified,subject,message:text("message",5,10000),revision};
}
