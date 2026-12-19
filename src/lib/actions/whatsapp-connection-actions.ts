"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/session";
import { getSql } from "@/lib/db/client";
import { authRateLimit } from "@/lib/security/auth-rate-limit";
import { disconnectWhatsappConnection, requestWhatsappConnection } from "@/lib/whatsapp/readiness-store";
import type { WhatsappSetupInput } from "@/lib/whatsapp/readiness-model";

function safeError(error: unknown) {
  return error instanceof Error && /^(Check |Do not submit|Use numeric|Reload |Confirm |Only the business owner|Too many requests)/.test(error.message)
    ? error.message
    : "Could not update WhatsApp setup. Check owner access and try again.";
}

export async function requestWhatsappSetupAction(input: WhatsappSetupInput) {
  try {
    const account = await requireSession();
    await authRateLimit(account.userId, "whatsapp-setup", 10, 3600);
    const data = await requestWhatsappConnection((sql, params) => getSql().query(sql, params), account, input);
    revalidatePath("/business/settings/whatsapp");
    return { ok: true as const, data };
  } catch (error) {
    return { ok: false as const, error: safeError(error) };
  }
}

export async function disconnectWhatsappSetupAction(revision: number) {
  try {
    const account = await requireSession();
    await authRateLimit(account.userId, "whatsapp-setup", 10, 3600);
    const data = await disconnectWhatsappConnection((sql, params) => getSql().query(sql, params), account, revision);
    revalidatePath("/business/settings/whatsapp");
    return { ok: true as const, data };
  } catch (error) {
    return { ok: false as const, error: safeError(error) };
  }
}
