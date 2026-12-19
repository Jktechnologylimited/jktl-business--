import { productCapabilities } from "@/lib/product-capabilities";
import { WIDGET_LOADER } from "@/lib/chatbot/loader";
export async function GET() {
  if (!productCapabilities().aiChatbot) return new Response("/* Chatbot is disabled. */", { headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store" } });
  return new Response(WIDGET_LOADER, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "X-JKTL-Widget": "1",
    },
  });
}
