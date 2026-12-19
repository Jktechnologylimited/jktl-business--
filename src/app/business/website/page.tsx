"use client";
import { SiteList } from "@/components/websites/site-list";
import { T } from "@/components/i18n/LanguageProvider";
import Link from "next/link";
import { useState } from "react";
import { useBusinessStore } from "@/lib/store";
import { getWebsiteTemplate } from "@/lib/website-templates";
import { CustomDomainField } from "@/components/website/custom-domain-field";
import { LogoUploadField } from "@/components/website/logo-upload-field";
import { updateWebsiteSettingsAction } from "@/lib/actions/business-actions";
export default function WebsitePage() {
  const profile = useBusinessStore((s) => s.data.profile);
  const mode = useBusinessStore((s) => s.mode);
  const infra = useBusinessStore((s) => s.data.infrastructure);
  const setProfile = useBusinessStore((s) => s.setWebsiteProfile);
  const [logoUrl, setLogoUrl] = useState(profile.logoUrl);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const template = getWebsiteTemplate(profile.websiteTemplateId);
  async function save() {
    setMessage("");
    setBusy(true);
    try {
      if (mode !== "live") {
        setProfile({ ...profile, logoUrl });
        setMessage("Demo website settings saved.");
        return;
      }
      const result = await updateWebsiteSettingsAction({
        ...profile,
        logoUrl,
      });
      if (!result.ok) {
        setMessage(result.error);
        return;
      }
      setProfile(result.data);
      setMessage("Business logo saved.");
    } catch {
      setMessage("Unable to save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-7">
      <SiteList mode={mode} onPrimaryAddressChange={(subdomain) => setProfile({ ...profile, subdomain, websiteRevision: (profile.websiteRevision || 0) + 1 })} />
      {template && !profile.websiteDeletedAt && !profile.websitePurgedAt && (
        <section className="rounded-xl border border-border bg-surface p-5">
          <h2 className="font-semibold">
            {template
              ? template.name
              : "Choose your website or landing-page design"}
          </h2>
          <p className="mt-2 text-sm text-ink-muted">
            {template
              ? `${profile.published ? "Published" : "Unpublished"} · ${profile.subdomain ? profile.subdomain + ".jktl.com.ng" : "Choose a free address before publishing"}`
              : "The fixed-layout editor has been replaced by the template editor. Any existing published site stays online until you save a new design."}
          </p>
          <div className="mt-4 flex flex-wrap gap-4 text-sm text-primary">
            <Link
              className="underline"
              href={`/business/website/template?template=${template.id}`}
            >
              Edit selected template →
            </Link>
            <Link
              className="underline"
              href="/business/templates"
            >
              <T>Browse professional templates →</T>
            </Link>
          </div>
        </section>
      )}
      {!profile.websiteDeletedAt && !profile.websitePurgedAt && <details className="rounded-xl border border-border bg-surface p-5">
        <summary className="cursor-pointer font-semibold">
          <T>Business logo & custom domain</T>
        </summary>
        <div className="mt-5 space-y-5">
          <LogoUploadField
            businessName={profile.displayName}
            value={logoUrl}
            onChange={setLogoUrl}
          />
          <button
            disabled={busy}
            onClick={save}
            className="rounded-lg bg-primary px-4 py-3 text-sm text-white"
          >
            {busy ? "Saving…" : "Save business logo"}
          </button>
          {message && (
            <p role="status" className="text-sm">
              {message}
            </p>
          )}
          <CustomDomainField
            profile={profile}
            subscriptionActive={
              mode !== "live" ||
              infra.entitled ||
              infra.subscriptionStatus === "active"
            }
            mode={mode}
          />
        </div>
      </details>}
    </div>
  );
}
