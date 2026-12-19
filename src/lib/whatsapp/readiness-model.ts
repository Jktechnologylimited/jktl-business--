export type WhatsappConnectionState = "not_requested" | "pending_setup" | "disconnected";

export interface WhatsappConnectionInfo {
  state: WhatsappConnectionState;
  businessAccountId: string;
  phoneNumberId: string;
  revision: number;
  updatedAt: string | null;
}

export interface WhatsappSetupInput {
  businessAccountId: string;
  phoneNumberId: string;
  revision: number;
  authorized: boolean;
}

/** Only non-secret identifiers are accepted. Ownership still needs Meta verification. */
export function parseWhatsappSetup(input: unknown): WhatsappSetupInput {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("Check the WhatsApp setup details.");
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some(key => !["businessAccountId", "phoneNumberId", "revision", "authorized"].includes(key)))
    throw Error("Do not submit access tokens or credentials in this form.");
  const ids = [value.businessAccountId, value.phoneNumberId];
  if (ids.some(id => typeof id !== "string" || (id.trim() !== "" && !/^[0-9]{5,25}$/.test(id.trim()))))
    throw Error("Use numeric Meta account and phone number IDs, or leave them empty.");
  if (!Number.isSafeInteger(value.revision) || Number(value.revision) < 0)
    throw Error("Reload the WhatsApp setup before saving.");
  if (value.authorized !== true)
    throw Error("Confirm that you are authorized to connect this business account.");
  return {
    businessAccountId: String(value.businessAccountId).trim(),
    phoneNumberId: String(value.phoneNumberId).trim(),
    revision: Number(value.revision),
    authorized: true,
  };
}

export function whatsappConnectionInfo(row?: Record<string, unknown>): WhatsappConnectionInfo {
  return {
    state: row?.state === "pending_setup" ? "pending_setup" : row?.state === "disconnected" ? "disconnected" : "not_requested",
    businessAccountId: String(row?.business_account_id || ""),
    phoneNumberId: String(row?.phone_number_id || ""),
    revision: Number(row?.revision || 0),
    updatedAt: row?.updated_at ? new Date(String(row.updated_at)).toISOString() : null,
  };
}

/** There is deliberately no active/sending state until official onboarding is implemented. */
export function automationReadiness(flags: { whatsappAutomation: boolean; whatsappAi: boolean }) {
  return {
    connected: false as const,
    canSendMessages: false as const,
    aiRepliesEnabled: false as const,
    automationFlagEnabled: flags.whatsappAutomation,
    aiFlagEnabled: flags.whatsappAi,
    reason: flags.whatsappAutomation
      ? "Official Meta account ownership, onboarding, webhook handling and messaging cost controls have not been validated. Automatic messaging remains unavailable."
      : "WhatsApp automation is disabled. Click-to-chat works separately without automated replies or AI.",
  };
}
