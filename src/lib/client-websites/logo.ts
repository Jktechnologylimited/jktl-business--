import "server-only";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { CLIENT_LOGO_MAX_INPUT, CLIENT_LOGO_MAX_STORED, CLIENT_LOGO_TYPES } from "./logo-policy";

/** Decode and re-encode raster uploads, preserving the whole logo and alpha.
 * Metadata and any non-image payload are discarded. No customer tenant is needed. */
export async function normalizeClientLogo(file: unknown) {
  if (!(file instanceof File) || file.size < 12 || file.size > CLIENT_LOGO_MAX_INPUT)
    throw Error("Choose a PNG, JPEG or WebP logo up to 3 MB.");
  if (!(CLIENT_LOGO_TYPES as readonly string[]).includes(file.type))
    throw Error("Choose a PNG, JPEG or WebP logo.");
  const input = Buffer.from(await file.arrayBuffer());
  // Reject disguised vector/document formats before invoking any decoder.
  const detected = input.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? "image/png"
    : input[0] === 255 && input[1] === 216 && input[2] === 255 ? "image/jpeg"
    : input.subarray(0,4).toString() === "RIFF" && input.subarray(8,12).toString() === "WEBP" ? "image/webp" : "";
  if (detected !== file.type) throw Error("Choose a valid PNG, JPEG or WebP logo.");
  let bytes: Buffer;
  try {
    const image = sharp(input, { limitInputPixels: 16_777_216, failOn: "warning" });
    const metadata = await image.metadata();
    const types: Record<string, string> = {png:"image/png",jpeg:"image/jpeg",webp:"image/webp"};
    if (!metadata.width || !metadata.height || metadata.width > 8192 || metadata.height > 8192 || types[metadata.format || ""] !== file.type)
      throw Error("Invalid logo image");
    const encode = (edge: number) => image.clone().rotate().resize({width:edge,height:edge,fit:"inside",withoutEnlargement:true}).png().toBuffer();
    bytes = await encode(512);
    if (bytes.length > CLIENT_LOGO_MAX_STORED) bytes = await encode(320);
  } catch {
    throw Error("Choose a valid, smaller PNG, JPEG or WebP logo.");
  }
  if (bytes.length > CLIENT_LOGO_MAX_STORED)
    throw Error("Logo is too detailed to save. Choose a smaller image and try again.");
  return {bytes,digest:createHash("sha256").update(bytes).digest("hex")};
}
