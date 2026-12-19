import { getSelectableWebsiteTemplate, getWebsiteTemplate, type WebsiteDocument } from "./website-templates";
export type TemplateQuery = (
  text: string,
  params: unknown[],
) => Promise<Record<string, unknown>[]>;
export async function saveTemplateDocument(
  query: TemplateQuery,
  input: {
    organizationId: string;
    templateId: string;
    document: WebsiteDocument;
    revision: number;
    published: boolean;
  },
) {
  if (!getWebsiteTemplate(input.templateId)) throw Error("Choose an available website template.");
  const legacyOnly = !getSelectableWebsiteTemplate(input.templateId);
  const rows = await query(
    `UPDATE business_profiles SET website_template_id=$1,website_document=$2::jsonb,website_revision=website_revision+1,theme_color=$3,published=$4 WHERE organization_id=$5 AND website_revision=$6${legacyOnly ? " AND website_template_id=$1" : ""}
      AND to_jsonb(business_profiles)->>'website_deleted_at' IS NULL
      AND to_jsonb(business_profiles)->>'website_purged_at' IS NULL
      AND (NOT $4 OR (subdomain ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' AND EXISTS(
        SELECT 1 FROM website_subdomains r WHERE r.subdomain=business_profiles.subdomain AND r.organization_id=business_profiles.organization_id AND r.site_id IS NULL AND NOT r.is_alias
      ))) RETURNING *`,
    [
      input.templateId,
      JSON.stringify(input.document),
      input.document.accent,
      input.published,
      input.organizationId,
      input.revision,
    ],
  );
  if (!rows[0])
    throw new Error(
      "The website changed in another session. Reload before saving again.",
    );
  return rows[0];
}
