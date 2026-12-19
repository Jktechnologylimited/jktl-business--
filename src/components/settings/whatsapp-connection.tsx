"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { requestWhatsappSetupAction, disconnectWhatsappSetupAction } from "@/lib/actions/whatsapp-connection-actions";
import type { WhatsappConnectionInfo } from "@/lib/whatsapp/readiness-model";

const field = "mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink";
const button = "rounded-lg border border-border px-4 py-2 text-sm font-medium disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

export function WhatsappConnectionSettings({ initial, reason }: { initial: WhatsappConnectionInfo; reason: string }) {
  const [info, setInfo] = useState(initial);
  const [businessAccountId, setBusinessAccountId] = useState(initial.businessAccountId);
  const [phoneNumberId, setPhoneNumberId] = useState(initial.phoneNumberId);
  const [authorized, setAuthorized] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();

  function save() {
    setNotice(""); setError("");
    startTransition(async () => {
      try {
        const result = await requestWhatsappSetupAction({ businessAccountId, phoneNumberId, revision: info.revision, authorized });
        if (!result.ok) { setError(result.error); return; }
        setInfo(result.data);
        setNotice("Setup request saved. Automatic replies are still unavailable; this has not connected your Meta account.");
      } catch { setError("Setup was not confirmed. Reload before trying again."); }
    });
  }
  function disconnect() {
    if (!window.confirm("Withdraw this WhatsApp automation setup request? Your website’s click-to-chat button will keep its own settings.")) return;
    setNotice(""); setError("");
    startTransition(async () => {
      try {
        const result = await disconnectWhatsappSetupAction(info.revision);
        if (!result.ok) { setError(result.error); return; }
        setInfo(result.data); setBusinessAccountId(""); setPhoneNumberId(""); setAuthorized(false);
        setNotice("Setup request disconnected. No Meta subscription, phone number or external account was changed.");
      } catch { setError("Disconnection was not confirmed. Reload before trying again."); }
    });
  }

  return <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
    <div><Link href="/business/website" className="text-sm text-primary underline">Back to websites</Link><h1 className="mt-3 font-display text-2xl font-semibold">WhatsApp automation setup</h1><p className="mt-2 text-sm leading-6 text-ink-muted">Your website can open a conversation using your own WhatsApp number today. Automated replies require a separate, verified official Meta connection.</p></div>
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <h2 className="font-semibold">Connection status</h2>
      <p className="mt-2 text-sm"><strong>{info.state === "pending_setup" ? "Setup requested — not connected" : info.state === "disconnected" ? "Disconnected" : "Not connected"}</strong></p>
      <p className="mt-2 text-sm leading-6 text-ink-muted">{reason}</p>
      <p className="mt-2 text-sm leading-6 text-ink-muted">This integration cannot send messages, create confirmed bookings or incur Meta or AI usage charges. No additional subscription is created.</p>
    </section>
    <section className="rounded-xl border border-border p-4 sm:p-5">
      <h2 className="font-semibold">Prepare your connection</h2>
      <p className="mt-2 text-sm leading-6 text-ink-muted">Only the business owner can prepare or withdraw a request. These optional numeric IDs are identifiers, not proof of ownership. JKTL must validate authorized onboarding before any account can be connected.</p>
      <form className="mt-4 space-y-4" onSubmit={event => { event.preventDefault(); save(); }}>
        <label className="block text-sm">Meta WhatsApp Business Account ID <span className="text-ink-muted">(optional)</span><input className={field} inputMode="numeric" autoComplete="off" maxLength={25} pattern="[0-9]{5,25}" placeholder="Your numeric business account ID" value={businessAccountId} onChange={event => setBusinessAccountId(event.target.value)} disabled={busy}/></label>
        <label className="block text-sm">Meta phone number ID <span className="text-ink-muted">(optional)</span><input className={field} inputMode="numeric" autoComplete="off" maxLength={25} pattern="[0-9]{5,25}" placeholder="Your numeric phone number ID" value={phoneNumberId} onChange={event => setPhoneNumberId(event.target.value)} disabled={busy}/></label>
        <p className="text-xs leading-5 text-ink-muted">Do not enter access tokens, passwords or API keys. This form stores no credentials and does not contact Meta.</p>
        <label className="flex items-start gap-2 text-sm leading-6"><input type="checkbox" className="mt-1" required checked={authorized} onChange={event => setAuthorized(event.target.checked)} disabled={busy}/>I am authorized to request a WhatsApp connection for this business.</label>
        <div className="flex flex-wrap gap-3"><button className={`${button} bg-primary text-on-primary`} disabled={busy || !authorized} type="submit">{busy ? "Saving…" : info.state === "disconnected" ? "Request reconnection setup" : "Save setup request"}</button>{info.state === "pending_setup" && <button type="button" className={button} disabled={busy} onClick={disconnect}>Withdraw request</button>}</div>
      </form>
      {notice && <p className="mt-4 text-sm leading-6 text-success" role="status">{notice}</p>}
      {error && <p className="mt-4 text-sm leading-6 text-danger" role="alert">{error}</p>}
    </section>
    <section className="rounded-xl border border-border p-4 sm:p-5"><h2 className="font-semibold">What happens before activation?</h2><p className="mt-2 text-sm leading-6 text-ink-muted">JKTL must complete official Meta authorization, verify ownership of the business phone number, validate signed webhooks and duplicate-event handling, and agree messaging consent, usage limits and cost controls. AI remains separately controlled. Requests do not automatically activate or send outreach.</p><Link href="/business/help" className="mt-3 inline-block text-sm text-primary underline">Contact support about setup</Link></section>
  </div>;
}
