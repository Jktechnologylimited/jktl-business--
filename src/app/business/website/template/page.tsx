import { redirect } from "next/navigation";
import Link from "next/link";
import { loadWebsite } from "@/lib/websites/service";
import type { WebsiteDocument } from "@/lib/website-templates";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { getBusinessProfile } from "@/lib/db/organizations";
import { getWebsiteTemplate, getSelectableWebsiteTemplate, defaultWebsiteTemplateId } from "@/lib/website-templates";
import { TemplateEditor } from "@/components/templates/TemplateEditor";
export const dynamic = "force-dynamic";
export default async function TemplateEditorPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string; site?: string }>;
}) {
  const params = await searchParams;
  if (params.template && !getWebsiteTemplate(params.template)) notFound();
  const session = await getSession();
  let profile = session
    ? await getBusinessProfile(session.organizationId)
    : null;
  if (params.site) {
    if (!session) redirect("/login");
    if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(params.site))
      notFound();
    const site = await loadWebsite(params.site);
    if (!site || !profile) notFound();
    profile = {
      ...profile,
      id: String(site.id),
      displayName: String(site.name),
      subdomain: String(site.subdomain),
      customDomain: "",
      customDomainVerified: false,
      published: Boolean(site.published),
      websiteTemplateId: String(site.template_id),
      websiteDocument: site.document as WebsiteDocument,
      websiteRevision: Number(site.revision),
    };
  }
  if (profile?.websiteDeletedAt || profile?.websitePurgedAt) {
    // The business profile still powers invoicing/billing. Only the removed
    // primary site's editor is unavailable; other sites keep their own state.
    if (!params.site) return (
      <section className="rounded-xl border border-border bg-paper p-6">
        <h1 className="text-2xl font-semibold">This website is unavailable</h1>
        <p className="mt-3 text-sm text-ink-muted">Manage recovery in Recently Deleted. Your business account, invoices and subscriptions are still available.</p>
        <Link href="/business/website/deleted" className="mt-4 inline-flex min-h-11 items-center text-blue-600 underline">View Recently Deleted</Link>
      </section>
    );
  }
  if (params.template && !getSelectableWebsiteTemplate(params.template) && profile?.websiteTemplateId !== params.template) notFound();
  const selected =
    getWebsiteTemplate(params.template)?.id ||
    profile?.websiteTemplateId ||
    defaultWebsiteTemplateId;
  return (
    <TemplateEditor
      key={`${profile?.id || "demo"}-${selected}`}
      initialProfile={profile}
      selectedId={selected}
      siteId={params.site}
    />
  );
}
