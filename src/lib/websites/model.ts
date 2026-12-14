import { subdomainCandidates, type SubdomainContext } from "@/lib/subdomain";
export type WebsiteCard = {
  id: string;
  kind: "primary" | "template" | "custom";
  name: string;
  subdomain: string;
  published: boolean;
  templateId: string;
  url: string;
  editUrl: string;
  revision: number;
};
export function addressSuggestions(name: string, context: SubdomainContext = {}) {
  return subdomainCandidates(name, context);
}
export function websiteUrl(slug: string) {
  return `https://${slug}.jktl.com.ng`;
}
export function externalWebsiteUrl(raw: unknown) {
  try {
    const u = new URL(String(raw));
    return ["https:", "http:"].includes(u.protocol) &&
      !u.username &&
      !u.password
      ? u.toString()
      : "";
  } catch {
    return "";
  }
}
