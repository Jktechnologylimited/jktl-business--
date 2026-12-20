"use client";
import { ImageUploadField, withWebsiteImage } from "@/components/website/image-upload-field";
import type {
  WebsiteDocument,
  BeautyContent,
  WebsiteOffering,
} from "@/lib/website-templates";
import { WebsiteContactFields } from "./WebsiteContactFields";
import { beautyPagePaths, beautyPageMeta } from "@/lib/website-templates";
export function BeautyFields({
  value,
  onChange,
  manageIdentity = true,
}: {
  value: WebsiteDocument;
  onChange: (value: WebsiteDocument) => void;
  manageIdentity?: boolean;
}) {
  const b = value.beauty;
  if (!b) return null;
  const input =
    "mt-2 block w-full rounded-lg border border-border bg-paper p-3 text-ink";
  const update = (change: Partial<BeautyContent>) =>
    onChange({ ...value, beauty: { ...b, ...change } });
  const text = (
    label: string,
    content: string,
    change: (v: string) => void,
    max = 1200,
    type = "text",
  ) => (
    <label key={label} className="block text-sm">
      {label}
      {max > 500 || label.toLowerCase().includes("description") ? (
        <textarea
          className={input}
          aria-label={label}
          value={content}
          maxLength={max}
          rows={3}
          onChange={(e) => change(e.target.value)}
        />
      ) : (
        <input
          className={input}
          aria-label={label}
          type={type}
          value={content}
          maxLength={max}
          onChange={(e) => change(e.target.value)}
        />
      )}
    </label>
  );
  const photograph = (label: string, src: string, change: (url: string) => WebsiteDocument) => (
    <ImageUploadField key={label} label={label} value={src} alt={value.imageMetadata?.[src]?.alt || ""}
      onChange={(url, alt) => onChange(withWebsiteImage(value, change(url), url, alt))} />
  );
  const offer = (index: number, change: Partial<WebsiteOffering>) =>
    onChange({
      ...value,
      offerings: value.offerings.map((s, i) =>
        i === index ? { ...s, ...change } : s,
      ),
    });
  return (
    <section className="space-y-6 rounded-xl border border-border p-4">
      <h3 className="text-lg font-semibold">
        {b.design === "tattoo"
          ? "Artist pages & details"
          : "Website pages & details"}
      </h3>
      <p className="text-sm text-ink-muted">
        Business name, logo, main copy, colours, gallery and social links use
        the existing website fields. Changes stay in your draft until you save.
        Booking requests use your published details; your business confirms
        availability.
      </p>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={b.demoContent}
          onChange={(e) => update({ demoContent: e.target.checked })}
        />
        Label content as demonstration material, including example prices, team
        and testimonials. Keep this on until you replace the sample information
        with your own.
      </label>
      {photograph("About page photograph", b.aboutImage, url => ({ ...value, beauty: { ...b, aboutImage: url } }))}
      {text(
        "Care & service principles — one point per line",
        b.philosophy.join("\n"),
        (v) => update({ philosophy: v.split("\n").filter(Boolean) }),
        2000,
      )}
      {manageIdentity && <WebsiteContactFields value={value} onChange={onChange} />}
      <h4 className="font-semibold">Other contact options</h4>
      {text("Map destination (HTTPS)", b.contact.mapUrl, v => update({ contact: { ...b.contact, mapUrl: v } }), 2000)}
      <h4 className="font-semibold">Opening hours</h4>
      {b.hours.map((h, i) => (
        <fieldset key={i} className="space-y-3 border-t border-border pt-3">
          <legend className="text-xs">Hours {i + 1}</legend>
          {text(
            "Day or days",
            h.day,
            (v) =>
              update({
                hours: b.hours.map((a, n) => (n === i ? { ...a, day: v } : a)),
              }),
            100,
          )}
          {text(
            "Hours",
            h.hours,
            (v) =>
              update({
                hours: b.hours.map((a, n) =>
                  n === i ? { ...a, hours: v } : a,
                ),
              }),
            100,
          )}
          <button
            type="button"
            onClick={() => update({ hours: b.hours.filter((_, n) => n !== i) })}
            className="text-sm underline"
          >
            Remove hours {i + 1}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        disabled={b.hours.length >= 14}
        onClick={() =>
          update({
            hours: [...b.hours, { day: "New day", hours: "By appointment" }],
          })
        }
        className="rounded border border-border p-3 text-sm"
      >
        Add opening hours
      </button>
      <h4 className="font-semibold">Stylist profiles</h4>
      {b.stylists.map((s, i) => (
        <fieldset key={i} className="space-y-3 border-t border-border pt-3">
          <legend className="text-xs">Stylist {i + 1}</legend>
          {(["name", "role", "bio", "image"] as const).map((key) => key === "image" ?
            photograph("Stylist photograph", s.image, url => ({ ...value, beauty: { ...b, stylists: b.stylists.map((stylist, n) => n === i ? { ...stylist, image: url } : stylist) } })) : text(
              "Stylist " + key,
              s[key],
              (v) =>
                update({
                  stylists: b.stylists.map((a, n) =>
                    n === i ? { ...a, [key]: v } : a,
                  ),
                }),
              key === "bio" ? 1200 : 100,
            ),
          )}
          <button
            type="button"
            onClick={() =>
              update({ stylists: b.stylists.filter((_, n) => n !== i) })
            }
            className="text-sm underline"
          >
            Remove stylist {i + 1}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        disabled={b.stylists.length >= 8}
        onClick={() =>
          update({
            stylists: [
              ...b.stylists,
              {
                name: "New stylist",
                role: "Stylist",
                bio: "Introduce your stylist.",
                image: b.aboutImage,
              },
            ],
          })
        }
        className="rounded border border-border p-3 text-sm"
      >
        Add stylist
      </button>
      <h4 className="font-semibold">Service page details</h4>
      <p className="text-xs text-ink-muted">
        Edit service names and descriptions in Services / offerings. Display
        prices are your website copy. Linked active services in Business use
        their authoritative booking price; other requests are enquiries until
        you confirm them.
      </p>
      {value.offerings.map((s, i) => (
        <fieldset key={i} className="space-y-3 border-t border-border pt-3">
          <legend className="text-sm font-semibold">
            {s.title || `Service ${i + 1}`}
          </legend>
          {(
            [
              "slug",
              "category",
              "duration",
              "price",
              "image",
              "preparation",
            ] as const
          ).map((key) => key === "image" ?
            photograph("Service photograph", s.image || "", url => ({ ...value, offerings: value.offerings.map((offering, n) => n === i ? { ...offering, image: url } : offering) })) : text(
              (
                {
                  slug: "Page address (lowercase words with hyphens)",
                  category: "Service category",
                  duration: "Duration",
                  price: "Display price",
                  image: "Service photograph",
                  preparation: "Before the appointment",
                } as const
              )[key],
              s[key] || "",
              (v) => offer(i, { [key]: v }),
              key === "preparation"
                  ? 1200
                  : key === "price"
                    ? 120
                    : 80,
            ),
          )}
          {text(
            "Benefits — one per line",
            (s.benefits || []).join("\n"),
            (v) => offer(i, { benefits: v.split("\n").filter(Boolean) }),
            2000,
          )}
        </fieldset>
      ))}
      <h4 className="font-semibold">Gallery categories</h4>
      {value.gallery.map((g, i) =>
        text(
          `Photo ${i + 1} category`,
          g.category || "",
          (v) =>
            onChange({
              ...value,
              gallery: value.gallery.map((a, n) =>
                n === i ? { ...a, category: v } : a,
              ),
            }),
          80,
        ),
      )}
      {b.design === "spa" && (
        <p className="text-sm text-ink-muted">
          Edit spa articles in Care notes & articles. Each title and answer
          becomes a readable care-note page. Keep titles unique; changing a
          title changes its page address.
        </p>
      )}
      {b.design === "tattoo" && (
        <div className="space-y-4">
          <h4 className="font-semibold">Guest visits</h4>
          <p className="text-xs text-ink-muted">
            Publish only confirmed venues and dates. Each card has its own
            detail page and enquiry link. Changing a city or studio changes its
            page address.
          </p>
          {(b.guestSpots || []).map((guest, i) => (
            <fieldset
              key={i}
              className="space-y-3 rounded-lg border border-border p-3"
            >
              <legend className="text-sm font-semibold">
                Guest visit {i + 1}
              </legend>
              {(
                ["city", "studio", "dates", "description", "image"] as const
              ).map((key) => key === "image" ?
                photograph("Guest visit photograph", guest.image, url => ({ ...value, beauty: { ...b, guestSpots: (b.guestSpots || []).map((spot, n) => n === i ? { ...spot, image: url } : spot) } })) : text(
                  {
                    city: "City",
                    studio: "Studio or venue",
                    dates: "Confirmed dates or availability",
                    description: "Guest visit description",
                    image: "Guest visit photograph",
                  }[key],
                  guest[key],
                  (v) =>
                    update({
                      guestSpots: (b.guestSpots || []).map((g, n) =>
                        n === i ? { ...g, [key]: v } : g,
                      ),
                    }),
                  key === "description"
                      ? 800
                      : key === "dates"
                        ? 160
                        : 120,
                ),
              )}
              <button
                type="button"
                className="text-sm underline"
                onClick={() =>
                  update({
                    guestSpots: (b.guestSpots || []).filter((_, n) => n !== i),
                  })
                }
              >
                Remove guest visit {i + 1}
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            className="rounded border border-border p-3 text-sm"
            disabled={(b.guestSpots || []).length >= 12}
            onClick={() =>
              update({
                guestSpots: [
                  ...(b.guestSpots || []),
                  {
                    city: "New city",
                    studio: `Guest visit ${(b.guestSpots || []).length + 1}`,
                    dates: "Dates to be confirmed",
                    description:
                      "Add confirmed guest-visit arrangements before publishing.",
                    image: b.aboutImage,
                  },
                ],
              })
            }
          >
            Add guest visit
          </button>
        </div>
      )}
      {b.design === "tress" && (
        <div className="space-y-4">
          <h4 className="font-semibold">Image comparison</h4>
          <p className="text-xs text-ink-muted">
            Use your own photographs and accurate labels. Stock images are
            inspiration, not proof of a result. Use genuine matched client
            photographs with permission for before-and-after comparisons.
          </p>
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={!!b.comparison}
              onChange={(e) =>
                update({
                  comparison: e.target.checked
                    ? {
                        leftImage: b.aboutImage,
                        rightImage: value.heroImage,
                        leftLabel: "First photograph",
                        rightLabel: "Second photograph",
                        caption: "Describe what these photographs show.",
                      }
                    : undefined,
                })
              }
            />
            Show image comparison
          </label>
          {b.comparison &&
            (
              [
                "leftImage",
                "rightImage",
                "leftLabel",
                "rightLabel",
                "caption",
              ] as const
            ).map((key) => key === "leftImage" || key === "rightImage" ?
              photograph(key === "leftImage" ? "First photograph" : "Second photograph", b.comparison![key], url => ({ ...value, beauty: { ...b, comparison: { ...b.comparison!, [key]: url } } })) : text(
                {
                  leftImage: "First photograph",
                  rightImage: "Second photograph",
                  leftLabel: "First photograph label",
                  rightLabel: "Second photograph label",
                  caption: "Comparison description",
                }[key],
                b.comparison![key],
                (v) => update({ comparison: { ...b.comparison!, [key]: v } }),
                key.endsWith("Image") ? 2000 : key === "caption" ? 500 : 80,
              ),
            )}
        </div>
      )}
      <h4 className="font-semibold">Search appearance for each page</h4>
      {beautyPagePaths(value).map((path) => {
        const meta = beautyPageMeta(value, path);
        const edit = (part: { title?: string; description?: string }) => {
          const current = { path, ...meta, ...part };
          const pages = [...b.pages.filter((p) => p.path !== path), current];
          if (path === "")
            onChange({
              ...value,
              seoTitle: current.title,
              seoDescription: current.description,
              beauty: { ...b, pages },
            });
          else update({ pages });
        };
        return (
          <fieldset
            key={path}
            className="space-y-3 border-t border-border pt-3"
          >
            <legend className="text-xs">/{path}</legend>
            {text("Page title", meta.title, (v) => edit({ title: v }), 100)}
            {text(
              "Meta description",
              meta.description,
              (v) => edit({ description: v }),
              320,
            )}
          </fieldset>
        );
      })}
    </section>
  );
}
