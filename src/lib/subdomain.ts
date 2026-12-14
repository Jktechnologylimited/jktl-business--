/**
 * Shared subdomain rules — imported by both the client-side settings form
 * (instant feedback while typing) and the server action (the actual
 * authority; the client check is just a courtesy, never trusted on its own).
 */

export const RESERVED_SUBDOMAINS = new Set([
  "games", "fantasy", "demo",
  "www",
  "app",
  "api",
  "admin",
  "business",
  "accounts",
  "mail",
  "ftp",
  "cdn",
  "static",
  "assets",
  "blog",
  "help",
  "support",
  "docs",
  "status",
  "dashboard",
  "jktl", "jktechnology", "jktechnologylimited", "jk-technology",
  "login", "signin", "signup", "auth", "oauth", "sso", "account",
  "billing", "payment", "payments", "checkout", "secure", "security", "abuse",
  "email", "webmail", "autodiscover", "autoconfig", "imap", "smtp", "pop",
  "ns1", "ns2", "root", "localhost", "admin-login", "support-team",
]);

const FORMAT_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Returns an error message if the subdomain is invalid, or null if it's fine
 * to try (uniqueness is checked separately, server-side only). */
export function subdomainFormatError(value: string): string | null {
  const v = value.trim().toLowerCase();
  if (v.length < 3 || v.length > 30) return "Must be 3–30 characters.";
  if (!FORMAT_RE.test(v)) return "Lowercase letters, numbers and single hyphens only — no leading, trailing or repeated hyphens.";
  if (RESERVED_SUBDOMAINS.has(v) || v.startsWith("jktl-")) return "That name is reserved — please choose another.";
  return null;
}

export type SubdomainContext = { city?: string; state?: string; category?: string; businessType?: string };
const words = (name: string) => name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").match(/[a-z0-9]+/g) || [];
/** A suggestion is not a reservation or availability assertion. */
export function cleanSubdomain(name: string): string {
  const tokens = words(name).filter(word => !["the", "and", "of"].includes(word));
  const concise = tokens.filter(word => !["limited", "ltd", "llc", "inc", "company", "medical", "diagnostics", "salon", "services"].includes(word));
  const selected = concise.length >= 2 && concise.join("").length >= 6 ? concise : tokens;
  let result = selected.join("").slice(0, 24) || "business";
  if (result.length < 3) result += "site";
  return result;
}
export function subdomainCandidates(name: string, context: SubdomainContext = {}): string[] {
  const base = cleanSubdomain(name);
  const city = words(context.city || "").join("");
  const cityShort = ({ portharcourt: "ph", lagos: "lag", abuja: "abj" } as Record<string, string>)[city] || city;
  const state = words(context.state || "").join("").replace(/state$/, "");
  const category = words(context.category || context.businessType || "").filter(w => !["general", "business", "personal"].includes(w)).join("");
  const full = words(name).filter(w => !["the", "and", "limited", "ltd", "llc", "inc"].includes(w)).join("");
  const suffixes = ["ng", cityShort, category, state, "online", "hq"].filter(Boolean);
  return [...new Set([base, ...suffixes.map(suffix => base.slice(0, 30 - Math.min(suffix.length, 12)) + suffix.slice(0, 12)), ...(full !== base ? [full.slice(0, 30)] : []), ...Array.from({ length: 10 }, (_, i) => base + (i + 2))])].filter(s => !subdomainFormatError(s));
}
