export const MAX_WEBSITE_IMAGE_BYTES = 3 * 1024 * 1024;
export const MAX_WEBSITE_IMAGE_DIMENSION = 12_000;
export const MAX_WEBSITE_IMAGE_PIXELS = 40_000_000;
export const WEBSITE_IMAGE_OUTPUT_DIMENSION = 2_400;

export interface WebsiteImage {
  id: string;
  url: string;
  width: number;
  height: number;
  mime: "image/webp";
  alt: string;
}

export interface MediaActor {
  organizationId: string;
  userId: string;
}

export class WebsiteMediaError extends Error {}

export function websiteId(value: unknown): string {
  if (value === "primary") return value;
  if (typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value))
    return value.toLowerCase();
  throw new WebsiteMediaError("Choose a valid website before uploading an image.");
}

export function imageAlt(value: unknown): string {
  if (value == null) return "";
  if (typeof value !== "string" || value.length > 200 || /[\u0000-\u001f\u007f<>]/.test(value))
    throw new WebsiteMediaError("Use a plain image description within 200 characters.");
  return value.trim();
}

export function mediaFailureMessage(error: unknown): string {
  if (error instanceof WebsiteMediaError) return error.message;
  if (["42P01", "42703", "42883"].includes(String((error as { code?: string })?.code)))
    return "Website image uploads need a database update. Please contact the JKTL team.";
  return "Could not save the image. Check your sign-in and try again.";
}
