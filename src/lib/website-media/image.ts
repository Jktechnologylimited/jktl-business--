import "server-only";
import sharp from "sharp";
import {
  MAX_WEBSITE_IMAGE_BYTES,
  MAX_WEBSITE_IMAGE_DIMENSION,
  MAX_WEBSITE_IMAGE_PIXELS,
  WEBSITE_IMAGE_OUTPUT_DIMENSION,
  WebsiteMediaError,
} from "./model";

function actualFormat(bytes: Buffer): "jpeg" | "png" | "webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

export async function optimizeWebsiteImage(file: Blob) {
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > MAX_WEBSITE_IMAGE_BYTES)
    throw new WebsiteMediaError("Choose a JPG, PNG or WebP image up to 3 MB.");
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length !== file.size || bytes.length > MAX_WEBSITE_IMAGE_BYTES)
    throw new WebsiteMediaError("Choose a JPG, PNG or WebP image up to 3 MB.");
  const format = actualFormat(bytes);
  if (!format) throw new WebsiteMediaError("Choose a valid JPG, PNG or WebP image.");
  try {
    const image = sharp(bytes, { limitInputPixels: MAX_WEBSITE_IMAGE_PIXELS, failOn: "warning" });
    const metadata = await image.metadata();
    if (metadata.format !== format || !metadata.width || !metadata.height)
      throw new WebsiteMediaError("Choose a valid JPG, PNG or WebP image.");
    if (metadata.width > MAX_WEBSITE_IMAGE_DIMENSION || metadata.height > MAX_WEBSITE_IMAGE_DIMENSION || metadata.width * metadata.height > MAX_WEBSITE_IMAGE_PIXELS)
      throw new WebsiteMediaError("Choose an image smaller than 12,000 pixels per side and 40 megapixels.");
    if ((metadata.pages ?? 1) > 1)
      throw new WebsiteMediaError("Choose a still JPG, PNG or WebP image.");
    const result = await image.rotate()
      .resize({ width: WEBSITE_IMAGE_OUTPUT_DIMENSION, height: WEBSITE_IMAGE_OUTPUT_DIMENSION, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .timeout({ seconds: 10 })
      .toBuffer({ resolveWithObject: true });
    if (result.data.length > MAX_WEBSITE_IMAGE_BYTES)
      throw new WebsiteMediaError("This image is too detailed to save. Choose a smaller image.");
    return { bytes: result.data, width: result.info.width, height: result.info.height, mime: "image/webp" as const };
  } catch (error) {
    if (error instanceof WebsiteMediaError) throw error;
    throw new WebsiteMediaError("That image could not be read. Choose a valid JPG, PNG or WebP image within the size and dimension limits.");
  }
}
