"use client";
import { useProductCapabilities } from "@/components/features/product-capabilities";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
const TemplateHelpChat = dynamic(() => import("./TemplateHelpChat"));
export function PublicTemplateHelp() {
  const path = usePathname();
  // One outer widget. Never mount in an iframe, tenant site or private workspace.
  return useProductCapabilities().aiAssistant && /^\/templates(?:\/[^/]+)?\/?$/.test(path) ? <TemplateHelpChat site="business" /> : null;
}
