import "server-only";
import { resolveProductCapabilities, type ProductCapability } from "./product-capability-model";
/** Authoritative server flags. No cookies, database reads, secrets or public env fallbacks. */
export function productCapabilities() {
  return resolveProductCapabilities(process.env);
}
export function requireProductCapability(feature: ProductCapability) {
  if (!productCapabilities()[feature]) throw new Error(feature === "aiChatbot" ? "CHATBOT_DISABLED" : "FEATURE_DISABLED");
}
