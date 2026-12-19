import "server-only";
import type { WebsiteDocument } from "@/lib/website-templates";
import { getSql } from "./client";
import { kobo, isoDate } from "./rows";
import type {
  BusinessProfile,
  Product,
  Service,
  Testimonial,
} from "@/lib/types";

/**
 * Reads for the public, unauthenticated business-website surface only.
 * Kept in its own module — deliberately separate from every other db/ file —
 * because these functions are the one place in the app that resolve a
 * tenant from something a random visitor typed (a subdomain), not from
 * `requireSession()`. Nothing here trusts a client-supplied organizationId;
 * callers only ever get one back from a subdomain lookup.
 */

function mapProfile(row: Record<string, unknown>): BusinessProfile {
  return {
    id: row.id as string,
    organizationId: row.organization_id as string,
    businessType: row.business_type as BusinessProfile["businessType"],
    displayName: row.display_name as string,
    phone: row.phone as string,
    email: row.email as string,
    address: row.address as string,
    city: row.city as string,
    state: row.state as string,
    countryCode: (row.country_code as string) || "NG",
    logoUrl: (row.logo_url as string) ?? null,
    coverPhotoUrl: (row.cover_photo_url as string) ?? null,
    subdomain: row.subdomain as string,
    published: Boolean(row.published),
    tagline: (row.tagline as string) ?? "",
    themeColor: (row.theme_color as string) || "#0f6e5c",
    customDomain: (row.custom_domain as string) ?? "",
    customDomainVerified: Boolean(row.custom_domain_verified),
    aboutText: (row.about_text as string) ?? "",
    aboutLong: (row.about_long as string) ?? "",
    galleryUrls: Array.isArray(row.gallery_urls)
      ? (row.gallery_urls as string[])
      : [],
    openingHours: Array.isArray(row.opening_hours)
      ? (row.opening_hours as Array<{ day: string; hours: string }>)
      : [],
    serviceAreas: Array.isArray(row.service_areas)
      ? (row.service_areas as string[])
      : [],
    faqs: Array.isArray(row.faqs)
      ? (row.faqs as Array<{ question: string; answer: string }>)
      : [],
    // Carried from the Google listing the site was generated from. Zero when
    // there was no listing, and the trust bar then renders nothing.
    rating: Number(row.rating ?? 0),
    reviewCount: Number(row.reviews ?? 0),
    instagramUrl: (row.instagram_url as string) ?? "",
    tiktokUrl: (row.tiktok_url as string) ?? "",
    facebookUrl: (row.facebook_url as string) ?? "",
    snapchatUrl: (row.snapchat_url as string) ?? "",
    fontPairId: (row.font_pair_id as string) || "classic",
    websiteRevision: Number(row.website_revision || 0),
    websiteTemplateId: (row.website_template_id as string) || "",
    websiteDocument:
      row.website_document &&
      typeof row.website_document === "object" &&
      Object.keys(row.website_document).length
        ? (row.website_document as WebsiteDocument)
        : null,
  };
}

function mapService(row: Record<string, unknown>): Service {
  return {
    id: row.id as string,
    organizationId: row.organization_id as string,
    name: row.name as string,
    category: row.category as string,
    priceKobo: kobo(row.price_kobo as string),
    durationMin: Number(row.duration_min),
    description: row.description as string,
    active: row.active as boolean,
    imageUrl: (row.image_url as string) ?? null,
  };
}

function mapProduct(row: Record<string, unknown>): Product {
  return {
    id: row.id as string,
    organizationId: row.organization_id as string,
    name: row.name as string,
    sku: row.sku as string,
    category: row.category as string,
    costKobo: kobo(row.cost_kobo as string),
    priceKobo: kobo(row.price_kobo as string),
    stockQty: Number(row.stock_qty),
    lowStockThreshold: Number(row.low_stock_threshold),
    supplier: row.supplier as string,
    active: row.active as boolean,
    imageUrl: (row.image_url as string) ?? null,
  };
}

function mapTestimonial(row: Record<string, unknown>): Testimonial {
  return {
    id: row.id as string,
    organizationId: row.organization_id as string,
    customerName: row.customer_name as string,
    quote: row.quote as string,
    rating:
      row.rating === null || row.rating === undefined
        ? null
        : Number(row.rating),
    createdAt: isoDate(row.created_at as string),
  };
}

export interface PublicSite {
  profile: BusinessProfile;
  services: Service[];
  products: Product[];
  testimonials: Testimonial[];
}

/** Returns the full public site for a subdomain — only when that business
 * has actually published it. Returns null for an unknown subdomain or one
 * that hasn't published yet, without distinguishing the two (a visitor
 * shouldn't be able to tell which). */
export async function getPublicSiteBySubdomain(
  subdomain: string,
): Promise<PublicSite | null> {
  // Older prospect sites used labels longer than today's creation form allows.
  // Accept every DNS label here so publishing a new rule cannot strand them.
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain)) return null;
  const sql = getSql();
  const rows =
    await sql`SELECT * FROM business_profiles WHERE subdomain = ${subdomain} AND published = true
      AND to_jsonb(business_profiles)->>'website_deleted_at' IS NULL
      AND to_jsonb(business_profiles)->>'website_purged_at' IS NULL`;
  let row: Record<string, unknown> | undefined = rows[0];
  if (!row) {
    try {
      const extra =
        await sql`SELECT to_jsonb(p) base,w.id,w.name,w.subdomain,w.template_id,w.document,w.revision,w.published FROM business_websites w JOIN business_profiles p ON p.organization_id=w.organization_id WHERE w.subdomain=${subdomain} AND w.published=true
          AND to_jsonb(w)->>'deleted_at' IS NULL AND to_jsonb(w)->>'purged_at' IS NULL LIMIT 1`;
      const w = extra[0];
      if (w)
        row = {
          ...(w.base as Record<string, unknown>),
          id: w.id,
          display_name: w.name,
          subdomain: w.subdomain,
          custom_domain: "",
          custom_domain_verified: false,
          website_template_id: w.template_id,
          website_document: w.document,
          website_revision: w.revision,
          published: w.published,
          theme_color: (w.document as { accent?: string })?.accent,
        };
    } catch (error) {
      if (
        !["42P01", "42703"].includes(String((error as { code?: string }).code))
      )
        throw error;
    }
  }
  if (!row) {
    try {
      // Aliases identify a site, never another address. Resolve the current
      // reservation on each visit, including after any number of later renames.
      const aliases = await sql`
        SELECT to_jsonb(p) profile
        FROM website_subdomain_aliases a
        JOIN website_subdomains current ON current.organization_id=a.organization_id
          AND current.site_id IS NOT DISTINCT FROM a.site_id AND NOT current.is_alias
        JOIN business_profiles p ON p.organization_id=a.organization_id AND p.subdomain=current.subdomain
        WHERE a.subdomain=${subdomain} AND a.site_id IS NULL AND p.published=true
          AND to_jsonb(p)->>'website_deleted_at' IS NULL AND to_jsonb(p)->>'website_purged_at' IS NULL
        UNION ALL
        SELECT to_jsonb(p)||jsonb_build_object(
          'id',w.id,'display_name',w.name,'subdomain',w.subdomain,
          'custom_domain','','custom_domain_verified',false,
          'website_template_id',w.template_id,'website_document',w.document,
          'website_revision',w.revision,'published',w.published,'theme_color',w.document->>'accent') profile
        FROM website_subdomain_aliases a
        JOIN website_subdomains current ON current.organization_id=a.organization_id
          AND current.site_id=a.site_id AND NOT current.is_alias
        JOIN business_websites w ON w.id=a.site_id AND w.organization_id=a.organization_id AND w.subdomain=current.subdomain
        JOIN business_profiles p ON p.organization_id=w.organization_id
        WHERE a.subdomain=${subdomain} AND w.published=true
          AND to_jsonb(w)->>'deleted_at' IS NULL AND to_jsonb(w)->>'purged_at' IS NULL
        LIMIT 1`;
      row = aliases[0]?.profile as Record<string, unknown> | undefined;
    } catch (error) {
      if (!['42P01', '42703'].includes(String((error as { code?: string }).code)))
        throw error;
    }
  }
  if (!row) return null;
  const profile = mapProfile(row);
  try {
    const plans =
      await sql`SELECT plan_id FROM website_plan_subscriptions WHERE organization_id=${profile.organizationId} AND period_end>now()`;
    profile.websiteHideBranding = Boolean(plans[0]);
  } catch (error) {
    if (!["42P01", "42703"].includes(String((error as { code?: string }).code)))
      throw error;
  }

  const [serviceRows, productRows, testimonialRows] = await Promise.all([
    sql`SELECT * FROM services WHERE organization_id = ${profile.organizationId} AND active = true ORDER BY category, name`,
    sql`SELECT * FROM products WHERE organization_id = ${profile.organizationId} AND active = true ORDER BY category, name`,
    sql`SELECT * FROM testimonials WHERE organization_id = ${profile.organizationId} ORDER BY created_at DESC`,
  ]);

  return {
    profile,
    services: serviceRows.map(mapService),
    products: productRows.map(mapProduct),
    testimonials: testimonialRows.map(mapTestimonial),
  };
}

/**
 * Resolves a subdomain to an organization id regardless of published state.
 * Used only for accepting a booking — a business owner should be able to
 * test their own booking flow before flipping the site live, and `published`
 * is purely a visibility switch for the page, not a security boundary. A
 * booking still can't happen against a subdomain that doesn't exist at all.
 */
export async function getOrganizationIdBySubdomain(
  subdomain: string,
): Promise<string | null> {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain)) return null;
  const sql = getSql();
  const rows =
    await sql`SELECT organization_id FROM business_profiles WHERE subdomain = ${subdomain}
      AND to_jsonb(business_profiles)->>'website_deleted_at' IS NULL
      AND to_jsonb(business_profiles)->>'website_purged_at' IS NULL`;
  if (rows[0]) return rows[0].organization_id as string;
  try {
    const extra =
      await sql`SELECT organization_id FROM business_websites WHERE subdomain=${subdomain}
        AND to_jsonb(business_websites)->>'deleted_at' IS NULL AND to_jsonb(business_websites)->>'purged_at' IS NULL`;
    if (extra[0]) return String(extra[0].organization_id);
    const aliases = await sql`
      SELECT a.organization_id FROM website_subdomain_aliases a
      JOIN website_subdomains current ON current.organization_id=a.organization_id
        AND current.site_id IS NOT DISTINCT FROM a.site_id AND NOT current.is_alias
      JOIN business_profiles p ON p.organization_id=a.organization_id
      LEFT JOIN business_websites w ON w.id=a.site_id AND w.organization_id=a.organization_id
      WHERE a.subdomain=${subdomain} AND (
        (a.site_id IS NULL AND p.subdomain=current.subdomain
          AND to_jsonb(p)->>'website_deleted_at' IS NULL AND to_jsonb(p)->>'website_purged_at' IS NULL)
        OR (w.subdomain=current.subdomain
          AND to_jsonb(w)->>'deleted_at' IS NULL AND to_jsonb(w)->>'purged_at' IS NULL)
      ) LIMIT 1`;
    return aliases[0] ? String(aliases[0].organization_id) : null;
  } catch (error) {
    if (["42P01", "42703"].includes(String((error as { code?: string }).code)))
      return null;
    throw error;
  }
}

/**
 * Resolves a verified custom domain (e.g. "www.glamhairstudio.com") back
 * to the business's underlying *.jktl.com.ng subdomain, so middleware can
 * rewrite to the exact same `/sites/<subdomain>` route it already uses for
 * direct subdomain visits — a custom domain is an alternate address for
 * the same site, not a separate page. Deliberately not filtered by
 * `published` here, matching `getOrganizationIdBySubdomain` above: the
 * page itself is what decides visibility, this is purely address
 * resolution. Only ever called from middleware for a host that didn't
 * already match `*.jktl.com.ng` or a reserved host.
 */
export async function getSubdomainByCustomDomain(
  host: string,
): Promise<string | null> {
  const sql = getSql();
  const rows = await sql`
    SELECT subdomain FROM business_profiles WHERE custom_domain = ${host} AND custom_domain_verified = true
  `;
  return rows[0] ? (rows[0].subdomain as string) : null;
}
