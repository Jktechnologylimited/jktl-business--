"use client";
import { ImageUploadField, withWebsiteImage } from "@/components/website/image-upload-field";
import { BeautyFields } from "@/components/templates/BeautyFields";
import { templateDraft, personalizeWebsiteDocument, type WebsiteDocument } from "@/lib/website-templates";
import { WebsiteContactFields } from "@/components/templates/WebsiteContactFields";
import { WebsiteWhatsAppSettingsFields } from "@/components/whatsapp/website-whatsapp-settings";
export function WebsiteFields({
  value,
  onChange,
  templateId,
  manageIdentity = true,
}: {
  value: WebsiteDocument;
  templateId?: string;
  manageIdentity?: boolean;
  onChange: (d: WebsiteDocument) => void;
}) {
  const fields: [keyof WebsiteDocument, string][] = [
    ["brandName", "Business name"],
    ["eyebrow", "Introductory label"],
    ["headline", "Home headline"],
    ["intro", "Home introduction"],
    ["ctaLabel", "Button label"],
    ["logoUrl", "Business logo"],
    ["heroImage", "Hero photograph"],
    ["aboutTitle", "About heading"],
    ["aboutText", "About description"],
    ["offeringsTitle", "Services heading"],
    ["contactTitle", "Contact heading"],
    ["contactText", "Contact description"],
    ["seoTitle", "Search title"],
    ["seoDescription", "Search description"],
  ];
  return (
    <div className="space-y-5">
      <WebsiteWhatsAppSettingsFields value={value} onChange={onChange} />
      {value.beauty && <BeautyFields value={value} onChange={onChange} manageIdentity={manageIdentity} />}
      {templateId === "hair-salon" && !value.beauty && (
        <div className="space-y-3 rounded-xl border border-border p-4">
          <p className="text-sm">
            The saved salon design is preserved. You can preview the updated
            multipage design while keeping this client&apos;s existing text,
            images and services. New sample sections remain labelled until
            replaced. Nothing is published until you save.
          </p>
          <button
            type="button"
            className="rounded-lg border border-border p-3"
            onClick={() =>
              onChange({ ...value, beauty: templateDraft("hair-salon").beauty })
            }
          >
            Preview updated salon design
          </button>
        </div>
      )}
      {!value.beauty && manageIdentity && <WebsiteContactFields value={value} onChange={onChange} />}
      {fields.filter(([key]) => manageIdentity || (key !== "brandName" && key !== "logoUrl")).map(([key, label]) => key === "logoUrl" || key === "heroImage" ? (
        <ImageUploadField key={key} label={label} value={String(value[key] || "")} alt={value.imageMetadata?.[String(value[key])]?.alt || ""} square={key === "logoUrl"}
          onChange={(url, alt) => onChange(withWebsiteImage(value, { ...value, [key]: url }, url, alt))} />
      ) : (
        <label className="block text-sm" key={key}>
          {label}
          <textarea
            aria-label={label}
            value={String(value[key] || "")}
            maxLength={3000}
            onChange={(e) => onChange(key === "brandName" ? personalizeWebsiteDocument(value, { brandName: e.target.value }) : { ...value, [key]: e.target.value })}
            className="mt-2 min-h-16 w-full rounded-xl border border-border-strong bg-paper p-3"
          />
        </label>
      ))}
      <label className="block text-sm">
        Service areas, one per line
        <textarea
          aria-label="Service areas, one per line"
          value={(value.serviceAreas || []).join("\n")}
          onChange={(e) =>
            onChange({
              ...value,
              serviceAreas: e.target.value.split("\n").filter(Boolean),
            })
          }
          className="mt-2 w-full rounded-xl border border-border-strong bg-paper p-3"
        />
      </label>
      {value.beauty && (
        <>
          {(["accent", "paper", "ink"] as const).map((key) => (
            <label key={key} className="block text-sm">
              {key} colour
              <input
                type="color"
                value={value[key]}
                onChange={(e) => onChange({ ...value, [key]: e.target.value })}
              />
            </label>
          ))}
          <label className="block text-sm">
            Social links (platform | HTTPS URL per line)
            <textarea
              className="mt-2 w-full border border-border bg-paper p-3"
              value={(value.socials || [])
                .map((g) => `${g.platform} | ${g.url}`)
                .join("\n")}
              onChange={(e) =>
                onChange({
                  ...value,
                  socials: e.target.value
                    .split("\n")
                    .filter(Boolean)
                    .map((line) => {
                      const [platform, ...url] = line.split(" | ");
                      return { platform, url: url.join(" | ") };
                    }),
                })
              }
            />
          </label>
          <label className="block text-sm">
            Client testimonials (name | quote | rating from 1 to 5 per line)
            <textarea
              className="mt-2 w-full border border-border bg-paper p-3"
              value={(value.reviews || [])
                .map((g) => `${g.name} | ${g.quote} | ${g.rating}`)
                .join("\n")}
              onChange={(e) =>
                onChange({
                  ...value,
                  reviews: e.target.value
                    .split("\n")
                    .filter(Boolean)
                    .map((line) => {
                      const parts = line.split(" | ");
                      return {
                        name: parts[0] || "",
                        quote: parts.slice(1, -1).join(" | "),
                        rating: Number(parts[parts.length - 1]),
                      };
                    }),
                })
              }
            />
          </label>
        </>
      )}
      {value.aboutImage !== undefined && <ImageUploadField label="About photograph" value={value.aboutImage} alt={value.imageMetadata?.[value.aboutImage]?.alt || ""}
        onChange={(url, alt) => onChange(withWebsiteImage(value, { ...value, aboutImage: url }, url, alt))} />}
      <h3 className="font-semibold">Gallery photographs</h3>
      {value.gallery.map((photo, index) => <ImageUploadField key={index} label={`Gallery photograph ${index + 1}`} value={photo.src} alt={photo.alt} descriptionLabel={value.design === "legal" ? "Attorney name & image description" : "Image description (alternative text)"}
        onChange={(url, alt) => onChange(withWebsiteImage(value, { ...value, gallery: value.gallery.map((item, n) => n === index ? { ...item, src: url, alt } : item) }, url, alt))} />)}
      <h3 className="font-semibold">Services / offerings</h3>
      {(value.offerings || []).map((offer, i) => (
        <fieldset className="rounded-xl border border-border p-4" key={i}>
          <legend className="px-2 text-xs">Offering {i + 1}</legend>
          <label className="block text-sm">
            Title
            <input
              value={offer.title}
              className="my-2 w-full rounded-lg border border-border-strong bg-paper p-2"
              onChange={(e) =>
                onChange({
                  ...value,
                  offerings: (value.offerings || []).map((o, j) =>
                    j === i ? { ...o, title: e.target.value } : o,
                  ),
                })
              }
            />
          </label>
          <label className="block text-sm">
            Description
            <textarea
              value={offer.description}
              className="mt-2 w-full rounded-lg border border-border-strong bg-paper p-2"
              onChange={(e) =>
                onChange({
                  ...value,
                  offerings: (value.offerings || []).map((o, j) =>
                    j === i ? { ...o, description: e.target.value } : o,
                  ),
                })
              }
            />
          </label>
          {!value.beauty && offer.image !== undefined && <ImageUploadField label="Offering photograph" value={offer.image} alt={value.imageMetadata?.[offer.image]?.alt || ""}
            onChange={(url, alt) => onChange(withWebsiteImage(value, { ...value, offerings: value.offerings.map((item, n) => n === i ? { ...item, image: url } : item) }, url, alt))} />}
          <button
            type="button"
            className="mt-3 text-sm text-primary underline"
            onClick={() =>
              onChange({
                ...value,
                offerings: (value.offerings || []).filter((_, j) => j !== i),
              })
            }
          >
            Remove offering {i + 1}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        disabled={(value.offerings || []).length >= 12}
        className="rounded-xl border border-border-strong p-3 text-sm"
        onClick={() =>
          onChange({
            ...value,
            offerings: [
              ...(value.offerings || []),
              { title: "", description: "" },
            ],
          })
        }
      >
        Add offering
      </button>
    </div>
  );
}
