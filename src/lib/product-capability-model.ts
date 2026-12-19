/** Public booleans only. Credentials and billing configuration never enter this shape. */
export interface ProductCapabilities {
  aiChatbot: boolean;
  aiAssistant: boolean;
  whatsappClickToChat: boolean;
  whatsappAutomation: boolean;
  whatsappAi: boolean;
}
export type ProductCapability = keyof ProductCapabilities;
export const DEFAULT_PRODUCT_CAPABILITIES: ProductCapabilities = {
  aiChatbot: false,
  aiAssistant: false,
  whatsappClickToChat: true,
  whatsappAutomation: false,
  whatsappAi: false,
};
/** Invalid/missing values fail closed for paid capabilities. */
export function resolveProductCapabilities(env: Record<string, string | undefined>): ProductCapabilities {
  const enabled = (key: string, fallback = false) => env[key] === undefined ? fallback : env[key]?.trim().toLowerCase() === "true";
  const aiChatbot = enabled("ENABLE_AI_CHATBOT");
  const aiAssistant = enabled("ENABLE_AI_ASSISTANT");
  const whatsappAutomation = enabled("ENABLE_WHATSAPP_AUTOMATION");
  return {
    aiChatbot,
    aiAssistant,
    whatsappClickToChat: enabled("ENABLE_WHATSAPP_CLICK_TO_CHAT", true),
    whatsappAutomation,
    whatsappAi: whatsappAutomation && aiChatbot && enabled("ENABLE_WHATSAPP_AI"),
  };
}
