import { getPublicSiteBySubdomain } from "@/lib/db/public";
import { isProspectOrganization } from "@/lib/db/prospects";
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
  if (!site?.profile.published)
    return new Response("User-agent: *\nDisallow: /\n", {
      headers: { "Content-Type": "text/plain", ...addressHeaders },
    });
  if (site.profile.subdomain !== subdomain) {
    const location = publicSiteAliasLocation(site, subdomain, request.headers, "robots.txt");
    return new Response(location ? null : "Not found", {
      status: location ? 308 : 404,
      headers: { ...addressHeaders, ...(location ? { Location: location } : {}) },
    });
  }
  const preview = await isProspectOrganization(site.profile.organizationId);
  return new Response(
    preview
      ? "User-agent: *\nDisallow: /\n"
      : `User-agent: *\nAllow: /\nSitemap: ${publicWebsiteOrigin(site.profile)}/sitemap.xml\n`,
    {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        ...addressHeaders,
      },
    },
  );
}
