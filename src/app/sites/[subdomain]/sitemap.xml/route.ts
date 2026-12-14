import { getPublicSiteBySubdomain } from "@/lib/db/public";
import { isProspectOrganization } from "@/lib/db/prospects";
import {
  websitePagePaths,
  getWebsiteTemplate,
  parseWebsiteDocument,
} from "@/lib/website-templates";
import { publicSiteAliasLocation, publicWebsiteOrigin } from "@/lib/beauty/public-pages";
export const dynamic = "force-dynamic";
const addressHeaders = {
  "Cache-Control": "no-store",
  "CDN-Cache-Control": "no-store",
  "Vercel-CDN-Cache-Control": "no-store",
};
export async function GET(
  request: Request,
  { params }: { params: Promise<{ subdomain: string }> },
) {
  const subdomain = (await params).subdomain.toLowerCase();
  const site = await getPublicSiteBySubdomain(subdomain);
  if (site?.profile.published && site.profile.subdomain !== subdomain) {
    const location = publicSiteAliasLocation(site, subdomain, request.headers, "sitemap.xml");
    return new Response(location ? null : "Not found", {
      status: location ? 308 : 404,
      headers: { ...addressHeaders, ...(location ? { Location: location } : {}) },
    });
  }
  if (
    !site?.profile.published ||
    (await isProspectOrganization(site.profile.organizationId))
  )
    return new Response("Not found", { status: 404, headers: addressHeaders });
  const template = getWebsiteTemplate(site.profile.websiteTemplateId);
  const paths =
    template && site.profile.websiteDocument
      ? websitePagePaths(
          template,
          parseWebsiteDocument(site.profile.websiteDocument),
        )
      : [""];
  const origin = publicWebsiteOrigin(site.profile);
  const escape = (s: string) =>
    s.replace(
      /[<>&"']/g,
      (c) =>
        ({
          "<": "&lt;",
          ">": "&gt;",
          "&": "&amp;",
          '"': "&quot;",
          "'": "&apos;",
        })[c]!,
    );
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((path) => `<url><loc>${escape(origin + "/" + path)}</loc></url>`).join("")}</urlset>`,
    {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        ...addressHeaders,
      },
    },
  );
}
