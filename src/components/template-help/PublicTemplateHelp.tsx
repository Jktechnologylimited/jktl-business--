"use client";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
const TemplateHelpChat = dynamic(() => import("./TemplateHelpChat"));
export function PublicTemplateHelp() {
  const path = usePathname();
  // One outer widget. Never mount in an iframe, tenant site or private workspace.
  return /^\/templates(?:\/[^/]+)?\/?$/.test(path) ? <TemplateHelpChat site="business" /> : null;
}
