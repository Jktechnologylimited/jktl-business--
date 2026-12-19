"use client";

import { MessageCircle } from "lucide-react";
import { useEffect, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useProductCapabilities } from "@/components/features/product-capabilities";
import {
  beautyServiceSlug,
  websiteWhatsAppHref,
  websiteWhatsAppSettings,
  type WebsiteDocument,
} from "@/lib/website-templates";
import styles from "./website-whatsapp.module.css";

export function WebsiteWhatsAppLink({ document, context, className, children, style }: {
  document: WebsiteDocument;
  context?: { kind: "service" | "product" | "appointment"; title?: string };
  className?: string;
  children?: React.ReactNode;
  style?: CSSProperties;
}) {
  const capabilities = useProductCapabilities();
  const href = capabilities.whatsappClickToChat ? websiteWhatsAppHref(document, context) : null;
  return href ? <a href={href} target="_blank" rel="noopener noreferrer" className={className} style={style} aria-label={`Chat with ${document.brandName || "this business"} on WhatsApp`}>
    {children || <>Chat on WhatsApp <MessageCircle size={17} aria-hidden="true" /></>}
  </a> : null;
}

/** One merchant-owned contact control for every template design. No API request or message is sent. */
export function WebsiteWhatsApp({ document, pagePath = "", floating = true, floatingStyle }: {
  document: WebsiteDocument;
  pagePath?: string;
  floating?: boolean;
  floatingStyle?: CSSProperties;
}) {
  const capabilities = useProductCapabilities();
  const settings = websiteWhatsAppSettings(document);
  if (!capabilities.whatsappClickToChat || !websiteWhatsAppHref(document)) return null;
  const path = pagePath.split(/[?#]/)[0];
  const product = path.startsWith("collection/") || path.startsWith("products/");
  const offering = document.offerings.find((entry, index) => path.endsWith("/" + beautyServiceSlug(entry, index)));
  const context = path === "book" || pagePath.includes("#book")
    ? { kind: "appointment" as const, title: offering?.title }
    : offering ? { kind: product ? "product" as const : "service" as const, title: offering.title } : undefined;
  const label = context?.kind === "appointment" ? "Request an appointment" : context ? "Ask about " + context.title : "Chat on WhatsApp";
  return <>
    {settings.contactButton && path === "contact" && <section className={styles.contact} aria-label="WhatsApp contact">
      <WebsiteWhatsAppLink document={document} className={styles.inline} />
      {settings.availabilityNote && <p>{settings.availabilityNote}</p>}
    </section>}
    {floating && <WebsiteWhatsAppLink document={document} context={context} style={floatingStyle} className={`${styles.floating} ${settings.placement === "right" ? styles.right : styles.left}`}>
      <MessageCircle size={22} aria-hidden="true" />
      <span className={styles.label}>{label}</span>
    </WebsiteWhatsAppLink>}
  </>;
}

/** Keep the same button visible within long mobile preview frames, rather than below the whole document. */
export function WebsiteWhatsAppPreview({ document: content, boundaryRef, pagePath }: {
  document: WebsiteDocument;
  boundaryRef: RefObject<HTMLIFrameElement | null>;
  pagePath?: string;
}) {
  const [placement, setPlacement] = useState<CSSProperties | null>(null);
  const side = websiteWhatsAppSettings(content).placement;
  useEffect(() => {
    let pending: number | null = null;
    const measure = () => {
      pending = null;
      const frame = boundaryRef.current;
      if (!frame) return setPlacement(null);
      const rect = frame.getBoundingClientRect();
      const left = Math.max(0, rect.left), right = Math.min(window.innerWidth, rect.right);
      const top = Math.max(0, rect.top), bottom = Math.min(window.innerHeight, rect.bottom);
      const value: CSSProperties | null = right-left < 200 || bottom-top < 180 ? null : {
        left: side === "left" ? left + 16 : "auto",
        right: side === "right" ? window.innerWidth - right + 16 : "auto",
        bottom: window.innerHeight - bottom + 16,
        maxWidth: right-left-32,
      };
      setPlacement(previous => JSON.stringify(previous) === JSON.stringify(value) ? previous : value);
    };
    const schedule = () => { if (pending === null) pending = requestAnimationFrame(measure); };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    if (boundaryRef.current) observer?.observe(boundaryRef.current);
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    schedule();
    return () => { observer?.disconnect(); window.removeEventListener("scroll", schedule, true); window.removeEventListener("resize", schedule); if (pending !== null) cancelAnimationFrame(pending); };
  }, [boundaryRef, side]);
  return placement ? createPortal(<WebsiteWhatsApp document={content} pagePath={pagePath} floatingStyle={placement} />, document.body) : null;
}
