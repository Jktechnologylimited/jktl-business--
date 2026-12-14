import { cache } from "react";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getPublicSiteBySubdomain } from "@/lib/db/public";
import { isProspectOrganization } from "@/lib/db/prospects";
import {
  websitePageMeta,
  getWebsiteTemplate,
  websitePagePaths,
  parseWebsiteDocument,
} from "@/lib/website-templates";
function templateSite(
  site: Awaited<ReturnType<typeof getPublicSiteBySubdomain>>,
) {
  if (!site?.profile.published) notFound();
  const template = getWebsiteTemplate(site.profile.websiteTemplateId);
  if (!template || !site.profile.websiteDocument) notFound();
  let doc;
  try {
    doc = parseWebsiteDocument(site.profile.websiteDocument);
  } catch {
    notFound();
  }
  return { site, doc, template };
}
export const getBeautySite = cache(async (subdomain: string, path = "") => {
  const site = await getPublicSiteBySubdomain(subdomain.toLowerCase());
  await redirectPublicSiteAlias(site, subdomain, path);
  return templateSite(site);
});

function hostname(value: string): string | null {
  if (value.length > 259 || /[\s\\/@?#%]/.test(value)) return null;
  const match = /^([^:]+)(?::([0-9]{1,5}))?$/.exec(value.toLowerCase());
  if (!match || (match[2] && (Number(match[2]) < 1 || Number(match[2]) > 65535))) return null;
  const name = match[1].replace(/\.$/, "");
  return name.length <= 253 && name.split(".").every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ? name : null;
}

export function publicWebsiteOrigin(profile: {
  customDomainVerified: boolean;
  customDomain: string;
  subdomain: string;
}) {
  const host = profile.customDomainVerified && profile.customDomain
    ? profile.customDomain
    : `${profile.subdomain}.${process.env.NEXT_PUBLIC_ROOT_DOMAIN || "jktl.com.ng"}`;
  // Published hosts are authorities only, never URLs, paths or credentials.
  if (!hostname(host) || host.includes(":")) throw Error("Invalid published host");
  return `https://${host}`;
}

/** The original browser URL is forwarded by middleware, with client values
 * overwritten. Set path/query separately so // or encoded paths cannot replace
 * the trusted destination host. Return no redirect on an unrelated custom host. */
export function publicSiteAliasLocation(
  site: Awaited<ReturnType<typeof getPublicSiteBySubdomain>>,
  requestedSubdomain: string,
  requestHeaders: Headers,
  fallbackPath = "",
): string | null {
  if (!site?.profile.published || site.profile.subdomain === requestedSubdomain.toLowerCase()) return null;
  const host = hostname(requestHeaders.get("host") || ""),
    root = hostname(process.env.NEXT_PUBLIC_ROOT_DOMAIN || "jktl.com.ng");
  if (!host || !root || !(host === root || host.endsWith("." + root) || host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1")) return null;
  let path = requestHeaders.get("x-jktl-public-pathname") || "/" + fallbackPath;
  const rewritten = requestHeaders.get("x-jktl-public-subdomain") === requestedSubdomain.toLowerCase();
  // Route params are decoded, while pathname retains escapes and case. The
  // matched route already established which tenant owns this first segment.
  const prefix = !rewritten && /^\/sites\/[^/]+(?=\/|$)/.exec(path)?.[0];
  if (prefix) path = path.slice(prefix.length) || "/";
  if (!path.startsWith("/") || /[\r\n\u0000]/.test(path)) return null;
  const query = requestHeaders.get("x-jktl-public-search") || "";
  if (query && (!query.startsWith("?") || /[\r\n\u0000]/.test(query))) return null;
  const destination = new URL(publicWebsiteOrigin(site.profile));
  destination.pathname = path;
  destination.search = query;
  return destination.href;
}

export async function redirectPublicSiteAlias(
  site: Awaited<ReturnType<typeof getPublicSiteBySubdomain>>,
  requestedSubdomain: string,
  fallbackPath = "",
) {
  if (!site || site.profile.subdomain === requestedSubdomain.toLowerCase()) return;
  const location = publicSiteAliasLocation(site, requestedSubdomain, await headers(), fallbackPath);
  if (!location) notFound();
  permanentRedirect(location);
}
export async function publicWebsiteBase(subdomain: string) {
  const host =
    (await headers()).get("host")?.split(":")[0]?.toLowerCase() || "";
  const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN || "jktl.com.ng";
  return [
    "localhost",
    "127.0.0.1",
    root,
    "business." + root,
    "app." + root,
  ].includes(host)
    ? `/sites/${subdomain}`
    : "";
}
export async function beautyMetadata(
  subdomain: string,
  path: string,
  loadedSite?: Awaited<ReturnType<typeof getPublicSiteBySubdomain>>,
): Promise<Metadata> {
  if (loadedSite) await redirectPublicSiteAlias(loadedSite, subdomain, path);
  const { site, doc, template } = loadedSite
    ? templateSite(loadedSite)
    : await getBeautySite(subdomain, path);
  if (!websitePagePaths(template, doc).includes(path)) notFound();
  const meta = websitePageMeta(template, doc, path),
    url = publicWebsiteOrigin(site.profile) + "/" + path;
  const title = meta.title.includes(doc.brandName)
    ? meta.title
    : `${meta.title} | ${doc.brandName}`;
  const preview = await isProspectOrganization(site.profile.organizationId);
  return {
    title: { absolute: title },
    description: meta.description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description: meta.description,
      url,
      siteName: doc.brandName,
      type: "website",
      images: [
        {
          url: new URL(doc.heroImage, publicWebsiteOrigin(site.profile)).href,
          alt: doc.brandName,
        },
      ],
    },
    ...(preview ? { robots: { index: false, follow: false } } : {}),
  };
}
export function beautyStructuredData(
  doc: ReturnType<typeof parseWebsiteDocument>,
  origin: string,
  path: string,
  profile: {
    phone: string;
    email: string;
    address: string;
    city: string;
    state: string;
    websiteTemplateId?: string | null;
  },
) {
  const template = getWebsiteTemplate(profile.websiteTemplateId);
  const b = doc.beauty,
    details = b?.contact || { phone: "", email: "", address: "" };
  return {
    "@context": "https://schema.org",
    "@type":
      doc.design === "coffee"
        ? "CafeOrCoffeeShop"
        : doc.design === "legal"
        ? "LegalService"
        : b?.design === "tattoo"
          ? "TattooParlor"
          : b?.design === "nail"
            ? "NailSalon"
            : b?.design === "bridal"
              ? "BeautySalon"
              : doc.beauty
                ? "HairSalon"
                : doc.design === "cosmetics"
                  ? "Store"
                  : doc.design === "jewellery"
                    ? "JewelryStore"
                    : doc.design === "dressmaker"
                      ? "ClothingStore"
                      : "Organization",
    name: doc.brandName,
    "@id":
      origin +
      (doc.design === "legal"
        ? "/#legal-practice"
        : doc.beauty
          ? "/#salon"
          : "/#business"),
    url: origin,
    mainEntityOfPage: origin + "/" + path,
    description: template
      ? websitePageMeta(template, doc, path).description
      : doc.seoDescription || doc.intro,
    image: new URL(doc.heroImage, origin).href,
    ...(!(doc.design === "legal" ||
    doc.design === "dressmaker" ||
    doc.design === "jewellery" ||
    doc.design === "cosmetics" ||
    doc.design === "coffee"
      ? doc.demoContent
      : b?.demoContent) &&
    (details.address || profile.address)
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: details.address || profile.address,
            addressLocality: profile.city,
            addressRegion: profile.state,
            addressCountry: "NG",
          },
        }
      : {}),
    ...(details.phone || profile.phone
      ? { telephone: details.phone || profile.phone }
      : {}),
    ...(details.email || profile.email
      ? { email: details.email || profile.email }
      : {}),
  };
}
