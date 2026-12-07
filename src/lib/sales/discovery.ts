import { clean } from "./model";
export type DiscoveryInput = { country: string; state: string; city: string; industry: string; businessName: string; website: "all" | "with" | "without"; pageToken?: string };
export type DiscoveryPlace = { id: string; name: string; category: string; address: string; phone: string; website: string; mapsUrl: string; attributions: { name: string; url: string }[] };
const https = (value: unknown) => typeof value === "string" && /^https:\/\//.test(value) ? value : "";
/** Official Places (New), no scraper. Results are transient and must not be
 * copied into our lead database; only Place IDs may be saved indefinitely. */
export async function searchPlaces(input: DiscoveryInput, apiKey: string, fetcher: typeof fetch = fetch) {
  const country = clean(input.country, "the country code", 2, true).toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) throw Error("Use a two-letter country code.");
  const textQuery = [clean(input.businessName, "business search", 120), clean(input.industry, "the industry", 120, true), clean(input.city, "the city", 100, true), clean(input.state, "the state", 100), country].filter(Boolean).join(", ");
  const pageToken = input.pageToken ? clean(input.pageToken, "the page token", 3000) : "";
  const response = await fetcher("https://places.googleapis.com/v1/places:searchText", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "places.id,places.displayName,places.primaryType,places.formattedAddress,places.nationalPhoneNumber,places.websiteUri,places.googleMapsUri,places.attributions,nextPageToken" },
    body: JSON.stringify({ textQuery, regionCode: country, languageCode: "en", pageSize: 10, ...(pageToken ? { pageToken } : {}) }),
  });
  if (!response.ok) throw Error(`Google Places request failed (${response.status}). Check the enabled API and key restrictions.`);
  const data = await response.json() as Record<string, unknown>;
  const places: DiscoveryPlace[] = (Array.isArray(data.places) ? data.places : []).slice(0, 10).map((value: Record<string, unknown>) => ({
    id: String(value.id || "").slice(0, 255), name: String((value.displayName as { text?: string })?.text || "").slice(0, 300),
    category: String(value.primaryType || "").slice(0, 120), address: String(value.formattedAddress || "").slice(0, 1000),
    phone: String(value.nationalPhoneNumber || "").slice(0, 80), website: https(value.websiteUri), mapsUrl: https(value.googleMapsUri),
    attributions: (Array.isArray(value.attributions) ? value.attributions : []).map((item: Record<string, unknown>) => ({ name: String(item.provider || ""), url: https(item.providerUri) })),
  })).filter(place => place.id && (input.website === "all" || (input.website === "with" ? Boolean(place.website) : !place.website)));
  return { places, nextPageToken: typeof data.nextPageToken === "string" ? data.nextPageToken : "" };
}
