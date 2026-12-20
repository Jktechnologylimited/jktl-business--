"use server";

import { availableWebsiteImages, uploadWebsiteImage } from "@/lib/website-media/service";
import { mediaFailureMessage, type WebsiteImage } from "@/lib/website-media/model";
import type { ActionResult } from "./types";

export async function uploadWebsiteImageAction(formData: FormData): Promise<ActionResult<WebsiteImage>> {
  try { return { ok: true, data: await uploadWebsiteImage(formData) }; }
  catch (error) { return { ok: false, error: mediaFailureMessage(error) }; }
}

export async function listWebsiteImagesAction(siteId: string): Promise<ActionResult<WebsiteImage[]>> {
  try { return { ok: true, data: await availableWebsiteImages(siteId) }; }
  catch (error) { return { ok: false, error: mediaFailureMessage(error) }; }
}
