"use client";
import { useProductCapabilities } from "@/components/features/product-capabilities";

import { useEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChatWidget, type ChatPreviewContent, type ChatPreviewPlacement } from "@/components/public-site/chat-widget";
import { textOnColor } from "@/lib/contact";
import type { WebsiteDocument } from "@/lib/website-templates";
import type { TemplateContact } from "./TemplateWebsite";

/** Reuse the published site's guide within the visible preview area. Only the
 * draft's public content is used; there are no AI, customer or lead API calls. */
function EnabledTemplatePreviewChat({ document: content, contact = {}, boundaryRef, standaloneOnly = false }: { document: WebsiteDocument; contact?: TemplateContact; boundaryRef?: RefObject<HTMLIFrameElement | null>; standaloneOnly?: boolean }) {
  const [placement, setPlacement] = useState<(ChatPreviewPlacement & {visible:boolean}) | null>(null);
  useEffect(() => {
    if (standaloneOnly && window.self !== window.top) return;
    let pending: number | null = null;
    const measure = () => {
      const frame = boundaryRef?.current;
      const rect = frame?.getBoundingClientRect() || {left:0,top:0,right:window.innerWidth,bottom:window.innerHeight};
      const left = Math.max(0,rect.left), top = Math.max(0,rect.top);
      const right = Math.min(window.innerWidth,rect.right), bottom = Math.min(window.innerHeight,rect.bottom);
      const next = {left:left+16,bottom:window.innerHeight-bottom+16,width:Math.min(320,Math.max(0,right-left-32)),maxHeight:Math.max(0,bottom-top-32),visible:(!boundaryRef || Boolean(frame)) && right-left>=200 && bottom-top>=240};
      setPlacement(previous => previous && Object.keys(next).every(key => previous[key as keyof typeof next] === next[key as keyof typeof next]) ? previous : next);
    };
    const schedule = () => {
      if (pending !== null) return;
      pending = window.requestAnimationFrame(() => {pending=null;measure();});
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    if (boundaryRef?.current) observer?.observe(boundaryRef.current);
    window.addEventListener("resize",schedule);
    window.addEventListener("scroll",schedule,true);
    schedule();
    return () => {window.removeEventListener("resize",schedule);window.removeEventListener("scroll",schedule,true);observer?.disconnect();if(pending!==null)window.cancelAnimationFrame(pending);};
  },[boundaryRef,standaloneOnly]);
  const source = content.contactDetails || content.beauty?.contact;
  const phone = contact.phone || source?.phone || "";
  const email = contact.email || source?.email || "";
  const address = contact.address || source?.address || "";
  const city = contact.city || content.contactDetails?.city || "";
  const state = contact.state || content.contactDetails?.state || "";
  const preview: ChatPreviewContent = {
    about: (content.aboutText || content.intro || "").slice(0, 1800),
    services: content.offerings.slice(0, 8).map(item => ({title:item.title,description:item.description,price:item.price})),
    faqs: content.faqs.slice(0, 3),
  };
  const color = /^#[\da-f]{6}$/i.test(content.accent) ? content.accent : "#112055";
  const revision = JSON.stringify([content.brandName, phone, email, address, city, state, color, preview]);
  if (!placement) return null;
  // Mount in the parent viewport, bounded to the visible preview. Mobile
  // frames can be an entire page tall, so iframe-fixed buttons sit offscreen.
  // Keep this on the left so it cannot cover JKTL's separate help control.
  return createPortal(<div hidden={!placement.visible} className="jktl-light" style={{fontFamily:"var(--font-body, ui-sans-serif, system-ui, sans-serif)"}}><ChatWidget key={revision} businessName={content.brandName} services={[]} products={[]} phone={phone} email={email} address={address} city={city} state={state} themeColor={color} textColor={textOnColor(color)} onSelectService={() => {}} preview={preview} previewPlacement={{left:placement.left,bottom:placement.bottom,width:placement.width,maxHeight:placement.maxHeight}}/></div>,document.body);
}

export function TemplatePreviewChat(props: Parameters<typeof EnabledTemplatePreviewChat>[0]) {
  return useProductCapabilities().aiChatbot ? <EnabledTemplatePreviewChat {...props} /> : null;
}
