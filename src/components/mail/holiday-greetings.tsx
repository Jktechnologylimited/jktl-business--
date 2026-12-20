"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertCircle, CalendarDays, Check, ChevronRight, Clock3, Mail,
  Monitor, Pause, Plus, Power, ShieldCheck, Smartphone, X,
} from "lucide-react";
import {
  getHolidayAdminData, previewHolidayCampaign, saveHolidayCampaign,
  sendHolidayTest, setHolidayCampaignState, setHolidayGlobalEnabled,
} from "@/lib/actions/holiday-actions";
import {
  HOLIDAY_DEFAULTS, holidayDate, lagosDate, lagosYear,
  type HolidayCampaign, type HolidayInput,
} from "@/lib/holidays/model";

type Data = Awaited<ReturnType<typeof getHolidayAdminData>>;
type Preview = Awaited<ReturnType<typeof previewHolidayCampaign>>;
type Choice = HolidayInput & Pick<HolidayCampaign, "enabled" | "status" | "counts">;
const emptyCounts = { eligible: 0, queued: 0, accepted: 0, failed: 0, unknown: 0, suppressed: 0 };
const field = "mt-1.5 block min-h-11 w-full min-w-0 rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:bg-surface disabled:text-ink-muted";
const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm font-semibold text-ink transition hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const primary = `${button} border-transparent bg-primary text-on-primary hover:bg-primary-strong`;
const card = "min-w-0 rounded-xl border border-border bg-paper";

function inputOf(c: Choice): HolidayInput {
  return {
    ...(c.id ? { id: c.id } : {}), occasionKey: c.occasionKey, name: c.name,
    kind: c.kind, year: c.year, sendDate: c.sendDate, sendTime: c.sendTime,
    dateVerified: c.dateVerified, subject: c.subject, message: c.message,
    revision: c.revision,
  };
}
function seeds(year: number): Choice[] {
  return HOLIDAY_DEFAULTS.map(c => ({
    ...c, year, sendDate: holidayDate(c.occasionKey, year), sendTime: "08:00",
    dateVerified: c.kind !== "verified", revision: 0,
    enabled: false, status: "DRAFT", counts: { ...emptyCounts },
  }));
}
function choicesFor(data: Data, year: number): Choice[] {
  const saved = data.campaigns.filter(c => c.year === year);
  return [...seeds(year).filter(c => !saved.some(s => s.occasionKey === c.occasionKey)), ...saved]
    .sort((a, b) => (a.sendDate || `${year}-99`).localeCompare(b.sendDate || `${year}-99`) || a.name.localeCompare(b.name));
}
function dateLabel(value: string) {
  return value ? new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" }).format(new Date(`${value}T12:00:00+01:00`)) : "Date verification needed";
}
function stateLabel(c: Choice) {
  if (!c.id) return "Not configured";
  if (c.enabled && c.status === "APPROVED") return "Enabled";
  return { DRAFT: "Draft", APPROVED: "Approved · off", PAUSED: "Paused", CANCELLED: "Cancelled" }[c.status];
}
function Stat({ label, value }: { label: string; value: number }) {
  return <div className="min-w-0 rounded-lg bg-surface px-3 py-2.5"><dt className="text-xs text-ink-muted">{label}</dt><dd className="mt-1 text-lg font-semibold tabular-nums">{value.toLocaleString("en-NG")}</dd></div>;
}

export function HolidayGreetings({ initial }: { initial: Data }) {
  const initialYear = lagosYear();
  const initialChoices = choicesFor(initial, initialYear);
  const first = initialChoices.find(c => c.sendDate >= lagosDate()) ?? initialChoices[0];
  const [data, setData] = useState(initial);
  const [year, setYear] = useState(initialYear);
  const [selected, setSelected] = useState<Choice | null>(first ?? null);
  const [draft, setDraft] = useState<HolidayInput | null>(first ? inputOf(first) : null);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile" | "text">("desktop");
  const [confirmation, setConfirmation] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const lock = useRef(false);
  const editorRef = useRef<HTMLHeadingElement>(null);
  const choices = choicesFor(data, year);
  const installed = data.installed;

  function choose(c: Choice, focus = false) {
    setSelected(c); setDraft(inputOf(c)); setDirty(false); setPreview(null); setConfirmation(false); setNotice(null);
    if (focus) requestAnimationFrame(() => editorRef.current?.focus());
  }
  function update(patch: Partial<HolidayInput>) {
    setDraft(value => value ? { ...value, ...patch } : value);
    setDirty(true); setPreview(null); setConfirmation(false);
  }
  function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setNotice(null);
    startTransition(async () => {
      try { await task(); }
      catch (e) { setNotice({ error: true, text: e instanceof Error ? e.message : "Could not complete this request. Please try again." }); }
      finally { lock.current = false; }
    });
  }
  async function reload(occasionKey = draft?.occasionKey, calendarYear = draft?.year) {
    const next = await getHolidayAdminData(); setData(next);
    const campaign = next.campaigns.find(c => c.occasionKey === occasionKey && c.year === calendarYear);
    if (campaign) { choose(campaign); setYear(campaign.year); }
  }
  async function save() {
    if (!draft) return;
    const result = await saveHolidayCampaign(draft);
    if (!result.ok) throw Error(result.error || "Could not save the holiday draft.");
    await reload();
    setNotice({ error: false, text: "Draft saved. The campaign is off until you explicitly approve and enable it." });
  }
  async function changeState(action: "approve" | "pause" | "cancel") {
    if (!selected?.id) return;
    const result = await setHolidayCampaignState(selected.id, selected.revision, action, action === "approve" && confirmation);
    if (!result.ok) throw Error(result.error || "Could not update this campaign.");
    await reload();
    setNotice({ error: false, text: action === "approve" ? "Campaign approved and enabled. The global setting and same-day processing window still apply." : action === "pause" ? "Campaign paused. Remaining unsent emails will not be submitted." : "Campaign cancelled. Remaining unsent emails will not be submitted." });
  }
  const nowDate = lagosDate();
  const lagosHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const missedWindow = Boolean(draft?.sendDate && (draft.sendDate < nowDate || (draft.sendDate === nowDate && lagosHour >= 8)));
  const needsVerification = draft?.kind === "verified" && (!draft.dateVerified || !draft.sendDate);
  const approvalBlocked = !selected?.id || dirty || needsVerification || missedWindow || data.configurationIssues.length > 0 || (selected.status === "APPROVED" && selected.enabled);
  const counts = selected?.id ? selected.counts : { ...emptyCounts, eligible: data.eligibility.eligible };

  return <section className="min-w-0 space-y-5 text-ink" aria-busy={pending}>
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="max-w-2xl">
        <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-accent-strong">Customer communications</p>
        <h2 className="text-2xl font-semibold tracking-tight">Holiday greetings</h2>
        <p className="mt-2 text-sm leading-6 text-ink-muted">Thoughtful seasonal messages for customers who choose to receive them. Review each occasion, verify its date and approve the final email before it can send.</p>
      </div>
      <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${data.enabled ? "bg-success-soft text-success" : "bg-surface-strong text-ink-muted"}`}><Power size={14} aria-hidden="true" />{data.enabled ? "Automation on" : "Automation off"}</span>
    </header>

    {!installed && <div role="alert" className="rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm text-warning">Holiday greetings are unavailable until migration 093 is installed. No campaigns are active.</div>}
    <div className={`${card} grid gap-5 p-4 sm:p-5 lg:grid-cols-[1fr_auto]`}>
      <div className="flex min-w-0 items-start gap-3">
        <span className="rounded-lg bg-accent-soft p-2 text-accent-strong"><Clock3 size={20} aria-hidden="true" /></span>
        <div className="min-w-0"><h3 className="font-semibold">Daily processing · 08:00 WAT</h3><p className="mt-1 max-w-3xl text-sm leading-6 text-ink-muted">Africa/Lagos (UTC+1). The existing daily job checks approved campaigns around 08:00. Queue pacing can delay submissions within that holiday only; this is not an exact-time delivery promise. Unsent greetings expire at midnight WAT.</p><p className="mt-2 text-xs leading-5 text-ink-muted">Approve before the scheduled day. Approval after the daily check cannot trigger an immediate send.</p><details className="mt-2 text-xs leading-5 text-ink-muted"><summary className="cursor-pointer font-medium">Processing capacity</summary><p className="mt-1">{data.schedule.note}</p></details></div>
      </div>
      <div className="flex flex-col justify-center gap-2 lg:max-w-52">
        <button className={data.enabled ? button : primary} disabled={pending || !installed || (!data.enabled && data.configurationIssues.length > 0)} onClick={() => run(async () => {
          const result = await setHolidayGlobalEnabled(!data.enabled);
          if (!result.ok) throw Error(result.error || "Could not update automation.");
          const next = await getHolidayAdminData(); setData(next);
          setNotice({ error: false, text: next.enabled ? "Global automation enabled. Only individually approved campaigns can send." : "Global automation disabled. Unsent holiday emails are paused." });
        })}><Power size={16} aria-hidden="true" />{data.enabled ? "Turn automation off" : "Enable automation"}</button>
        <p className="text-xs leading-5 text-ink-muted">Individual campaign approval is also required.</p>
      </div>
    </div>

    {data.configurationIssues.length > 0 && <div className="rounded-xl border border-warning/30 bg-warning-soft p-4 text-warning"><div className="flex items-center gap-2 font-semibold"><AlertCircle size={17} aria-hidden="true" />Configuration needs attention</div><ul className="mt-2 list-disc space-y-1 pl-6 text-sm">{data.configurationIssues.map(issue => <li key={issue}>{issue}</li>)}</ul><Link className="mt-3 inline-block text-sm font-semibold underline underline-offset-4" href="/admin/emails/branding">Review email branding and sender settings</Link></div>}
    {notice && <p role={notice.error ? "alert" : "status"} className={`rounded-lg border p-3 text-sm ${notice.error ? "border-danger/30 bg-danger-soft text-danger" : "border-success/30 bg-success-soft text-success"}`}>{notice.text}</p>}

    <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[310px_minmax(0,1fr)]">
      <aside className={`${card} overflow-hidden`} aria-label="Holiday campaigns">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
          <h3 className="font-semibold">Occasions</h3>
          <label className="flex items-center gap-2 text-xs text-ink-muted">Year<select className="min-h-9 rounded-lg border border-border bg-paper px-2 text-sm text-ink" value={year} disabled={pending} onChange={e => {
            const nextYear = Number(e.target.value); setYear(nextYear);
            const next = choicesFor(data, nextYear)[0]; if (next) choose(next);
          }}>{Array.from(new Set([initialYear - 1, initialYear, initialYear + 1, initialYear + 2, ...data.campaigns.map(c => c.year)])).filter(y => y >= 2026).sort((a, b) => a - b).map(y => <option key={y} value={y}>{y}</option>)}</select></label>
        </div>
        <div className="p-3 xl:hidden"><label className="text-xs font-medium text-ink-muted">Occasion<select aria-label="Occasion" className={field} value={selected?.occasionKey || ""} disabled={pending} onChange={e => { const next = choices.find(c => c.occasionKey === e.target.value); if (next) choose(next, true); }}><option disabled value="">Choose an occasion</option>{choices.map(c => <option key={c.occasionKey} value={c.occasionKey}>{c.name} · {dateLabel(c.sendDate)} · {stateLabel(c)}</option>)}</select></label></div>
        <div className="hidden divide-y divide-border xl:block">{choices.map(c => {
          const active = selected?.occasionKey === c.occasionKey && selected.year === c.year;
          return <button key={`${c.occasionKey}-${c.year}`} type="button" disabled={pending} aria-current={active ? "true" : undefined} className={`flex min-h-24 w-full items-center gap-3 p-4 text-left transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-accent ${active ? "bg-primary-soft" : "bg-paper"}`} onClick={() => choose(c, true)}>
            <CalendarDays className={active ? "text-primary" : "text-ink-muted"} size={19} aria-hidden="true" />
            <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{c.name}</span><span className="mt-1 block text-xs text-ink-muted">{dateLabel(c.sendDate)}</span><span className={`mt-1.5 inline-block text-xs font-medium ${c.enabled ? "text-success" : c.kind === "verified" && !c.dateVerified ? "text-warning" : "text-ink-muted"}`}>{c.kind === "verified" && !c.dateVerified ? "Verify Nigerian observance" : stateLabel(c)}</span></span><ChevronRight size={16} className="shrink-0 text-ink-muted" aria-hidden="true" />
          </button>;
        })}</div>
        <div className="border-t border-border p-3"><button className={`${button} w-full`} disabled={pending || !installed} onClick={() => {
          choose({ occasionKey: "", name: "", kind: "custom", year, sendDate: "", sendTime: "08:00", dateVerified: false, subject: "", message: "Hello {{businessName}},\n\n\n\nWarm wishes,", revision: 0, enabled: false, status: "DRAFT", counts: { ...emptyCounts } }, true);
        }}><Plus size={16} aria-hidden="true" />Add an occasion</button></div>
      </aside>

      {draft && selected && <div className="min-w-0 space-y-5">
        <section className={`${card} p-4 sm:p-5`} aria-labelledby="holiday-editor-title">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 id="holiday-editor-title" ref={editorRef} tabIndex={-1} className="text-lg font-semibold outline-none">{draft.name || "New occasion"}</h3><p className="mt-1 text-xs text-ink-muted">{stateLabel(selected)}{dirty ? " · Unsaved changes" : ""} · {draft.year}</p></div><span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-strong">Seasonal · optional</span></div>
          <form className="mt-5 space-y-4" onSubmit={e => { e.preventDefault(); run(save); }}>
            <fieldset disabled={pending || !installed} className="min-w-0 space-y-4">
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <label className="min-w-0 text-sm font-medium">Occasion name<input required maxLength={100} minLength={3} value={draft.name} className={field} onChange={e => update({ name: e.target.value, ...(!selected.id && draft.kind === "custom" ? { occasionKey: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60).replace(/-$/, "") } : {}) })} /></label>
                <label className="min-w-0 text-sm font-medium">Calendar year<input required type="number" min={2026} max={2199} readOnly={Boolean(selected.id)} value={draft.year} className={field} onChange={e => {
                  const nextYear = Number(e.target.value); const valid = nextYear >= 2026 && nextYear <= 2199;
                  update({ year: nextYear, ...(valid && ["fixed", "easter"].includes(draft.kind) ? { sendDate: holidayDate(draft.occasionKey, nextYear) } : { sendDate: "", dateVerified: false }) });
                }} />{selected.id && <span className="mt-1.5 block text-xs font-normal leading-5 text-ink-muted">Each year has its own campaign. Choose another year under Occasions to prepare that year’s greeting.</span>}</label>
                <label className="min-w-0 text-sm font-medium">Scheduled date<input required={draft.kind !== "verified"} type="date" min={`${draft.year}-01-01`} max={`${draft.year}-12-31`} value={draft.sendDate} readOnly={["fixed", "easter"].includes(draft.kind)} className={field} onChange={e => update({ sendDate: e.target.value, ...(draft.kind === "verified" ? { dateVerified: false } : {}) })} /><span className="mt-1.5 block text-xs font-normal leading-5 text-ink-muted">{draft.kind === "fixed" ? "Annual fixed date, calculated for this year." : draft.kind === "easter" ? "Gregorian Easter Sunday, calculated for this year." : draft.kind === "verified" ? "Confirm the Nigerian observance date for this calendar year." : "Choose this occasion’s date in Africa/Lagos."}</span></label>
                <label className="min-w-0 text-sm font-medium">Earliest sending time · WAT<input required type="time" max="08:00" value={draft.sendTime} className={field} onChange={e => update({ sendTime: e.target.value })} /><span className="mt-1.5 block text-xs font-normal leading-5 text-ink-muted">Choose 08:00 or earlier for the daily 08:00 WAT check. Provider acceptance may occur later that day.</span></label>
              </div>
              {draft.kind === "verified" && <label className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm leading-6 text-warning"><input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-primary" checked={draft.dateVerified} disabled={!draft.sendDate} onChange={e => update({ dateVerified: e.target.checked })} /><span>I have verified {draft.name || "this Eid"}’s Nigerian observance date for {draft.year}. Estimated dates must not be approved.</span></label>}
              {draft.kind === "custom" && <label className="block text-sm font-medium">Occasion identifier<input required minLength={3} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" readOnly={Boolean(selected.id)} value={draft.occasionKey} className={field} onChange={e => update({ occasionKey: e.target.value })} /><span className="mt-1.5 block text-xs font-normal leading-5 text-ink-muted">A permanent reference using lowercase letters, numbers and hyphens. Generated from the name for new occasions.</span></label>}
              <label className="block text-sm font-medium">Email subject<input required minLength={3} maxLength={160} value={draft.subject} className={field} onChange={e => update({ subject: e.target.value })} /></label>
              <label className="block text-sm font-medium">Greeting message<textarea required minLength={5} maxLength={10000} rows={8} value={draft.message} className={`${field} resize-y leading-6`} onChange={e => update({ message: e.target.value })} /><span className="mt-1.5 block text-xs font-normal leading-5 text-ink-muted">Use {"{{businessName}}"} to greet the business. The shared JKTL signature, footer and communication preferences link are included automatically.</span></label>
              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4"><button type="submit" className={primary}><Check size={16} aria-hidden="true" />Save draft</button><button type="button" className={button} onClick={() => run(async () => {
                setPreview(await previewHolidayCampaign(draft));
                setNotice({ error: false, text: "Preview generated from this draft using the shared JKTL email layout. No email was sent." });
              })}><Monitor size={16} aria-hidden="true" />Preview draft</button><span className="text-xs leading-5 text-ink-muted">Saving edits switches this campaign off and requires new approval.</span></div>
            </fieldset>
          </form>
        </section>

        <section className={`${card} p-4 sm:p-5`} aria-label="Campaign eligibility and results">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Audience & results</h3><span className="text-xs text-ink-muted">{selected.id ? "Campaign totals" : "Current eligibility estimate"}</span></div>
          <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3"><Stat label="Eligible" value={counts.eligible} /><Stat label="Queued" value={counts.queued} /><Stat label="Provider accepted" value={counts.accepted} /><Stat label="Failed" value={counts.failed} /><Stat label="Unknown" value={counts.unknown} /><Stat label="Suppressed" value={counts.suppressed} /></dl>
          <p className="mt-3 text-xs leading-5 text-ink-muted">Provider accepted means the email provider accepted a submission; it does not confirm inbox delivery. Unknown outcomes require provider review before any retry.</p>
          <details className="mt-4 rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent">Review recipient eligibility</summary><p className="mt-3 text-sm leading-6 text-ink-muted">Only registered, active business account owners with explicit seasonal-greeting consent qualify. Prospects and unclaimed demos are excluded. Addresses are deduplicated across organizations. Preferences and suppression are checked again before sending.</p><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-xs text-ink-muted">Currently eligible</dt><dd className="mt-1 font-semibold">{data.eligibility.eligible.toLocaleString()}</dd></div><div><dt className="text-xs text-ink-muted">No seasonal consent</dt><dd className="mt-1 font-semibold">{data.eligibility.notOptedIn.toLocaleString()}</dd></div><div><dt className="text-xs text-ink-muted">Suppressed</dt><dd className="mt-1 font-semibold">{data.eligibility.suppressed.toLocaleString()}</dd></div><div><dt className="text-xs text-ink-muted">Ineligible accounts</dt><dd className="mt-1 font-semibold">{data.eligibility.ineligible.toLocaleString()}</dd></div><div><dt className="text-xs text-ink-muted">Duplicate addresses removed</dt><dd className="mt-1 font-semibold">{data.eligibility.deduplicated.toLocaleString()}</dd></div></dl><p className="mt-3 text-xs leading-5 text-ink-muted">Seasonal consent starts off. Customers control it in their existing email preferences; no religion is inferred and no upgrade advertising is added.</p></details>
        </section>

        {preview && <section className={`${card} overflow-hidden`} aria-label="Email design preview"><div className="space-y-3 border-b border-border p-4"><h3 className="font-semibold">Email preview</h3><p className="break-words text-sm"><span className="text-ink-muted">Subject: </span>{preview.subject}</p><div className="flex flex-wrap gap-2" role="group" aria-label="Email preview format"><button type="button" className={button} aria-pressed={previewMode === "desktop"} onClick={() => setPreviewMode("desktop")}><Monitor size={16} aria-hidden="true" />Desktop</button><button type="button" className={button} aria-pressed={previewMode === "mobile"} onClick={() => setPreviewMode("mobile")}><Smartphone size={16} aria-hidden="true" />Mobile</button><button type="button" className={button} aria-pressed={previewMode === "text"} onClick={() => setPreviewMode("text")}>Plain text</button></div></div><div className="min-w-0 bg-surface p-2 sm:p-4">{previewMode === "text" ? <pre className="max-h-[600px] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-paper p-4 text-sm leading-6">{preview.text}</pre> : <iframe title={`${previewMode === "mobile" ? "Mobile" : "Desktop"} holiday email preview`} sandbox="" referrerPolicy="no-referrer" srcDoc={preview.html} className="mx-auto block max-w-full rounded-lg border border-border bg-white" style={{ width: previewMode === "mobile" ? 375 : "100%", height: 620 }} />}</div></section>}

        <section className={`${card} p-4 sm:p-5`} aria-labelledby="approval-title"><div className="flex items-start gap-3"><ShieldCheck size={21} className="mt-0.5 shrink-0 text-accent-strong" aria-hidden="true" /><div><h3 id="approval-title" className="font-semibold">Review & approve</h3><p className="mt-1 text-sm leading-6 text-ink-muted">Approval enables this occasion’s first production send. It requires a saved draft, a verified date where applicable and a future daily processing window.</p></div></div>
          {dirty && <p className="mt-3 text-sm text-warning">Save your changes before approving or sending a test.</p>}
          {needsVerification && <p className="mt-3 text-sm text-warning">Verify and save the Nigerian observance date before approval.</p>}
          {missedWindow && <p className="mt-3 text-sm text-warning">This date’s daily approval window has passed. Choose an upcoming occasion or year; late approval will not send a stale greeting.</p>}
          {!data.enabled && <p className="mt-3 text-sm text-ink-muted">Global automation is off. An approved campaign remains on hold until automation is enabled.</p>}
          <label className="mt-4 flex items-start gap-3 rounded-lg bg-surface p-3 text-sm leading-6"><input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-primary" checked={confirmation} disabled={pending || approvalBlocked || !installed} onChange={e => setConfirmation(e.target.checked)} /><span>I approve the saved subject, message, eligible audience and {dateLabel(selected.sendDate)} schedule for {selected.name || "this occasion"}, and authorize production sending within that day’s window.</span></label>
          <div className="mt-4 flex flex-wrap gap-2"><button className={primary} disabled={pending || !installed || approvalBlocked || !confirmation} onClick={() => run(() => changeState("approve"))}><ShieldCheck size={16} aria-hidden="true" />{selected.enabled && selected.status === "APPROVED" ? "Approved & enabled" : "Approve & enable campaign"}</button><button className={button} disabled={pending || !installed || !selected.id || selected.status === "PAUSED" || selected.status === "CANCELLED"} onClick={() => run(() => changeState("pause"))}><Pause size={16} aria-hidden="true" />Pause unsent</button><button className={button} disabled={pending || !installed || !selected.id || selected.status === "CANCELLED"} onClick={() => run(() => changeState("cancel"))}><X size={16} aria-hidden="true" />Cancel unsent</button></div>
          <div className="mt-5 border-t border-border pt-4"><button className={button} disabled={pending || !installed || !selected.id || dirty} onClick={() => run(async () => {
            const result = await sendHolidayTest(selected.id!);
            if (!result.ok) throw Error(result.error || "Test submission failed.");
            setNotice({ error: false, text: "Test submitted to your authorized administrator email. Provider acceptance does not confirm inbox delivery." });
          })}><Mail size={16} aria-hidden="true" />Send test to my admin email</button><p className="mt-2 break-words text-xs leading-5 text-ink-muted">Tests use the saved draft and go only to {data.authorizedAdminEmail || "your signed-in administrator email"}. No customer recipients are included. An active campaign still requires separate approval.</p></div>
        </section>
      </div>}
    </div>
    <section className={`${card} overflow-hidden`} aria-label="Past campaign results">
      <div className="border-b border-border p-4 sm:p-5"><h3 className="font-semibold">Recent campaign results</h3><p className="mt-1 text-xs leading-5 text-ink-muted">Latest recorded outcomes across occasions. Recipient addresses are masked. An accepted submission is not proof of inbox delivery.</p></div>
      {data.recentResults.length === 0 ? <p className="p-5 text-sm text-ink-muted">No holiday email outcomes have been recorded yet.</p> : <ul className="divide-y divide-border">{data.recentResults.map(result => <li key={result.id} className="flex min-w-0 flex-wrap items-start justify-between gap-3 p-4 sm:px-5"><div className="min-w-0"><p className="break-all text-sm font-medium">{result.recipient}</p><p className="mt-1 text-xs text-ink-muted">{data.campaigns.find(c => c.id === result.campaignId)?.name || "Holiday greeting"} · {new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" }).format(new Date(result.updatedAt))} WAT</p>{result.detail && <p className="mt-1 max-w-2xl break-words text-xs leading-5 text-ink-muted">{result.detail}</p>}</div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${result.state === "ACCEPTED" ? "bg-success-soft text-success" : result.state === "FAILED" || result.state === "UNKNOWN" ? "bg-warning-soft text-warning" : "bg-surface text-ink-muted"}`}>{result.state === "ACCEPTED" ? "Provider accepted" : result.state.charAt(0) + result.state.slice(1).toLowerCase()}</span></li>)}</ul>}
    </section>
  </section>;
}
