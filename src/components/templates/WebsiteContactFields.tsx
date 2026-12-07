"use client";
import {
  personalizeWebsiteDocument,
  type WebsiteDocument,
  type WebsiteContactDetails,
} from "@/lib/website-templates";

export function WebsiteContactFields({ value, onChange }: {
  value: WebsiteDocument;
  onChange: (document: WebsiteDocument) => void;
}) {
  const fields: { key: keyof WebsiteContactDetails; label: string; placeholder: string; max: number; type?: string }[] = [
    { key: "email", label: "Public business email", placeholder: "hello@yourbusiness.com", max: 254, type: "email" },
    { key: "phone", label: "Public business phone", placeholder: "+234 800 000 0000", max: 40, type: "tel" },
    { key: "address", label: "Street address", placeholder: "Your business address", max: 300 },
    { key: "city", label: "City", placeholder: "City or town", max: 100 },
    { key: "state", label: "State or region", placeholder: "State or region", max: 100 },
  ];
  return (
    <fieldset className="space-y-4">
      <legend className="font-semibold">Public website contact details</legend>
      <p className="text-xs leading-6 text-ink-muted">
        These details appear on this website. Leave a field blank to use your
        business profile where available. Your login email is not copied here.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(({ key, label, placeholder, max, type }) => (
          <label key={key} className="block text-sm">
            {label}
            <input
              className="mt-2 block w-full rounded-lg border border-border bg-paper p-3 text-ink"
              type={type || "text"}
              maxLength={max}
              placeholder={placeholder}
              value={value.contactDetails
                ? value.contactDetails[key] || ""
                : key === "email" || key === "phone" || key === "address"
                  ? value.beauty?.contact[key] || ""
                  : ""}
              onChange={e => onChange(personalizeWebsiteDocument(value, { [key]: e.target.value }))}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
