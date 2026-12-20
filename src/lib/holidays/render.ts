import { escapeHtml } from "@/lib/mail/layout";
export function holidayBody(message: string, businessName = "Your business") {
  const text = message.replaceAll("{{businessName}}",businessName);
  return {text,html:text.split(/\n\s*\n/).map(p=>`<p style="margin:0 0 18px">${escapeHtml(p).replaceAll("\n","<br>")}</p>`).join("")};
}
