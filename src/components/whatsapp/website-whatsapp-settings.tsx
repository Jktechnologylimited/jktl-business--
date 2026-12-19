"use client";

import Link from "next/link";
import { useId } from "react";
import { useProductCapabilities } from "@/components/features/product-capabilities";
import {
  normalizeWebsiteWhatsAppNumber,
  websiteWhatsAppSettings,
  type WebsiteDocument,
  type WebsiteWhatsAppSettings,
} from "@/lib/website-templates";
import { WebsiteWhatsAppLink } from "./website-whatsapp";
import styles from "./website-whatsapp.module.css";

export function WebsiteWhatsAppSettingsFields({ value, onChange }: {
  value: WebsiteDocument;
  onChange: (document: WebsiteDocument) => void;
}) {
  const capabilities = useProductCapabilities();
  const placementId = useId();
  const settings = websiteWhatsAppSettings(value);
  const update = (patch: Partial<WebsiteWhatsAppSettings>) => onChange({ ...value, whatsapp: { ...settings, ...patch } });
  const field = "mt-2 block w-full rounded-lg border border-border bg-paper p-3 text-ink";
  const valid = !settings.number || Boolean(normalizeWebsiteWhatsAppNumber(settings.number));
  return <details id="whatsapp-chat" className="rounded-xl border border-border bg-surface p-5">
    <summary className="cursor-pointer font-semibold">WhatsApp &amp; Chat</summary>
    <div className="mt-5 space-y-4 text-sm">
      <p className="leading-6 text-ink-muted">Use your business’s own WhatsApp number. Visitors open WhatsApp and choose whether to send an enquiry. This does not send automatic messages or enable an AI subscription. Changes are saved with your website.</p>
      {!capabilities.whatsappClickToChat && <p role="status" className="rounded-lg border border-border p-3">Website WhatsApp buttons are currently paused. Your settings are preserved.</p>}
      <label className="flex items-start gap-3"><input type="checkbox" checked={settings.enabled} onChange={event => update({enabled:event.target.checked})} />Show the WhatsApp website button</label>
      <label className="block">Business WhatsApp number<input className={field} type="tel" inputMode="tel" autoComplete="tel" maxLength={40} placeholder="+234 803 123 4567" value={settings.number} aria-invalid={!valid} aria-describedby="whatsapp-number-help" onChange={event => update({number:event.target.value})} /></label>
      <p id="whatsapp-number-help" className={valid ? "text-xs text-ink-muted" : "text-xs text-danger"}>{valid ? "Use a Nigerian mobile number or include + and the country code for an international number. Enter only a number your business is authorized to use." : "Enter a valid WhatsApp number. International numbers need + and their country code."}</p>
      <div><label htmlFor={placementId} className="block">Button position</label><select id={placementId} className={field} value={settings.placement} onChange={event => update({placement:event.target.value as "left"|"right"})}><option value="left">Bottom left</option><option value="right">Bottom right</option></select></div>
      <label className="block">Default enquiry message<textarea className={field} rows={3} maxLength={500} value={settings.message} placeholder={`Hello ${value.brandName || ""}, I found your website and would like to make an enquiry.`} onChange={event => update({message:event.target.value})} /></label>
      <label className="flex items-start gap-3"><input type="checkbox" checked={settings.contactButton} onChange={event => update({contactButton:event.target.checked})} />Also show WhatsApp on the contact page</label>
      <label className="flex items-start gap-3"><input type="checkbox" checked={settings.contextualEnquiries} onChange={event => update({contextualEnquiries:event.target.checked})} />Use the selected service, product or appointment in enquiry messages</label>
      <label className="block">Response hours or handoff note (optional)<input className={field} maxLength={240} placeholder="Our reception team replies Monday–Friday, 9am–5pm." value={settings.availabilityNote} onChange={event => update({availabilityNote:event.target.value})} /></label>
      {settings.enabled && valid && settings.number && <div className="rounded-lg border border-border p-4"><p className="mb-3 text-xs text-ink-muted">Button preview · opens a draft conversation; no message is sent automatically.</p><WebsiteWhatsAppLink document={value} className={styles.inline} /></div>}
      <p className="text-xs leading-6 text-ink-muted">Automated WhatsApp replies require a separately authorized business connection. <Link href="/business/settings/whatsapp" className="text-blue-600 underline">Automation setup</Link></p>
    </div>
  </details>;
}
