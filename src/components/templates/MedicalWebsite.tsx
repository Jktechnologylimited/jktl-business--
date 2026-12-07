/* eslint-disable @next/next/no-img-element -- Compressed local/customer images avoid runtime image optimization work. */
"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, ArrowRight, Check, LogIn, Menu, X, Flower2, HeartHandshake, ClipboardList } from "lucide-react";
import { beautyNotePath, beautyServiceSlug, templateLoginPath, websitePageHref, websitePagePaths, websitePageMeta, type WebsiteTemplate, type WebsiteDocument } from "@/lib/website-templates";
import { BeautyRequestForm, type BeautyRequest } from "./BeautyWebsite";
import type { TemplateContact } from "./TemplateWebsite";
import styles from "./MedicalWebsite.module.css";

export function MedicalWebsite({ template, document: doc, contact = {}, preview = false, hideBranding = false, basePath = "", pagePath = "", onNavigate, onRequest, onInteraction, businessSection }: {
  template: WebsiteTemplate; document: WebsiteDocument; contact?: TemplateContact; preview?: boolean; hideBranding?: boolean;
  basePath?: string; pagePath?: string; onNavigate?: (path: string) => void; businessSection?: ReactNode;
  onInteraction?: (kind: "cta" | "contact") => void;
  onRequest?: (input: BeautyRequest) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [menu, setMenu] = useState(false), root = useRef<HTMLDivElement>(null), reduced = useReducedMotion();
  const [journeyStep, setJourneyStep] = useState(0);
  const cinematic = doc.medicalVariant === "cinematic";
  const forest = doc.medicalVariant === "forest";
  const interactiveJourney = cinematic || doc.medicalVariant === "soma";
  const hasQuestionsPage = doc.beauty?.pages.some(page => page.path === "faqs");
  const currentStep = Math.min(journeyStep, Math.max(0, doc.featureItems.length - 1));
  const path = pagePath.split(/[?#]/)[0], route = (to: string) => websitePageHref(basePath, to);
  const service = doc.offerings.find((s, i) => path === "services/" + beautyServiceSlug(s, i));
  const note = doc.faqs.find((f, i) => path === beautyNotePath(f.question, i));
  const meta = websitePageMeta(template, doc, path);
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email || "") ? contact.email : "";
  const phone = (contact.phone || "").replace(/[^+\d]/g, "");
  const location = [contact.address, contact.city, contact.state].filter(Boolean).join(", ");
  useEffect(() => { if (onNavigate) root.current?.ownerDocument.defaultView?.scrollTo({ top: 0 }); }, [pagePath, onNavigate]);
  const photo = (src: string, alt: string, eager = false) => <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" onError={e => { if (!e.currentTarget.dataset.fallback) { e.currentTarget.dataset.fallback = "true"; e.currentTarget.src = "/template-photos/african/spa-mask.jpg"; } }} />;
  const button = (to: string, label: string, secondary = false) => <a className={secondary ? styles.secondary : styles.button} href={route(to)} onClick={() => onInteraction?.("cta")}>{label}<ArrowUpRight size={17} aria-hidden="true" /></a>;
  const treatmentCards = <div className={styles.cards}>{doc.offerings.map((s, i) => <article key={beautyServiceSlug(s, i)}>{photo(s.image || doc.heroImage, s.title)}<div><span className={styles.eyebrow}>0{i + 1} / Personal care</span><h3>{s.title}</h3><p>{s.description}</p>{s.price && <p className={styles.price}>{s.price}</p>}<a href={route("services/" + beautyServiceSlug(s, i))}>Explore treatment <ArrowUpRight size={17} aria-hidden="true" /></a></div></article>)}</div>;
  const approach = <section className={styles.split}><div className={styles.roundImage}>{photo(doc.beauty!.aboutImage, "African healthcare professionals discussing a care plan")}</div><div><p className={styles.eyebrow}>THE WAY WE CARE</p><h2>{doc.featureTitle}</h2><p>{doc.featureText}</p><ol className={styles.steps}>{doc.featureItems.map((s, i) => <li key={i}><span>0{i + 1}</span><p>{s}</p></li>)}</ol>{button("book", doc.ctaLabel)}</div></section>;
  const journey = interactiveJourney ? <section className={styles.journey} aria-label="Your consultation journey">
    <div className={styles.journeyPhoto}>{photo(doc.gallery[currentStep % doc.gallery.length]?.src || doc.heroImage, doc.gallery[currentStep % doc.gallery.length]?.alt || "Editorial skin-care portrait")}</div>
    <div className={styles.journeyShade} aria-hidden="true" />
    <div className={styles.journeyBody}><p className={styles.eyebrow}>STEP {String(currentStep + 1).padStart(2, "0")} / YOUR OWN PACE</p><h2>{doc.featureTitle}</h2><motion.div key={currentStep} initial={false} animate={reduced ? undefined : { y: [8, 0] }} transition={{ duration: .3 }} aria-live="polite" className={styles.journeyAnswer}><p>{doc.featureItems[currentStep]}</p></motion.div><p className={styles.journeySummary}>{doc.featureText}</p>{button("book", doc.ctaLabel)}</div>
    <div className={styles.journeyControls} role="group" aria-label="Explore care steps">{doc.featureItems.map((_, i) => <button type="button" key={i} aria-pressed={currentStep === i} onClick={() => setJourneyStep(i)}><span>{["Consult", "Plan", "Choose", "Review"][i] || "Step " + (i + 1)}</span><span>{String(i + 1).padStart(2, "0")}</span></button>)}</div>
  </section> : forest ? <section className={styles.forestJourney}><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>HERE IS WHAT HAPPENS NEXT</p><h2>{doc.featureTitle}</h2></div><p>{doc.featureText}</p></div><ol>{doc.featureItems.map((step, i) => <li key={i}>{photo(doc.gallery[i % doc.gallery.length]?.src || doc.heroImage, doc.gallery[i % doc.gallery.length]?.alt || "Editorial skin-care photograph")}<span className={styles.eyebrow}>0{i + 1}</span><h3>{["A conversation", "A personal plan", "Your decision", "Care & follow-up"][i] || "Your next step"}</h3><p>{step}</p></li>)}</ol></section> : approach;
  const questions = <section className={styles.faq}><div><p className={styles.eyebrow}>GOOD QUESTIONS, CLEAR ANSWERS</p><h2>{doc.faqTitle}</h2><p>Take your time. We are here to talk it through.</p></div><div>{doc.faqs.map((f, i) => <details key={i}><summary>{f.question}</summary><p>{f.answer}</p><a href={route(beautyNotePath(f.question, i))}>Read more <ArrowRight size={16} aria-hidden="true" /></a></details>)}</div></section>;
  const request = <section className={styles.request}><div><p className={styles.eyebrow}>LET’S START WITH HELLO</p><h2>{doc.contactTitle}</h2><p>{doc.contactText}</p><div className={styles.consultation}><ClipboardList size={22} aria-hidden="true" /><div><h3>Your personal consultation</h3><p>Discuss your goals, suitable options and current fees before deciding.</p></div></div>{email && <a href={"mailto:" + email}>{email}</a>}{phone && <p><a href={"tel:" + phone}>{phone}</a></p>}{location && <p>{location}</p>}{preview && <p className={styles.small}>Demonstration design · sample photography, not patient results.</p>}</div><div className={styles.form}><h3>{path === "contact" ? "Send an enquiry" : "Request an appointment"}</h3><BeautyRequestForm kind={path === "contact" ? "contact" : "appointment"} document={doc} initialService={service ? beautyServiceSlug(service, doc.offerings.indexOf(service)) : ""} onRequest={onRequest} /></div></section>;
  return <div ref={root} data-layout="medical" data-medical-variant={doc.medicalVariant || "classic"} className={styles.site} style={{ "--medical-paper": doc.paper, "--medical-ink": doc.ink, "--medical-accent": doc.accent } as CSSProperties} onKeyDown={e => { if (e.key === "Escape") setMenu(false); }} onClickCapture={e => {
    if (!onNavigate || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest("a"); if (!a || a.target) return;
    const href = a.getAttribute("href"); const destination = websitePagePaths(template, doc).find(p => route(p) === href);
    if (destination !== undefined) { e.preventDefault(); setMenu(false); onNavigate(destination); }
  }}>
    <a className={styles.skip} href="#medical-content">Skip to content</a>
    <header className={styles.header}><a className={styles.brand} href={route("")}>{doc.logoUrl ? photo(doc.logoUrl, doc.brandName) : doc.brandName}</a><nav aria-label="Main website navigation" className={menu ? styles.navOpen : styles.nav}><a href={route("services")}>Treatments</a><a href={route("about")}>Our approach</a><a href={route("gallery")}>The experience</a>{hasQuestionsPage && <a href={route("faqs")}>FAQs</a>}<a href={route("contact")}>Contact</a></nav><div className={styles.headerActions}><a href={templateLoginPath(template.id)} aria-label="Sign in to JKTL Business" className={styles.login}><LogIn size={19} aria-hidden="true" /></a><span className={styles.desktopCta}>{button("book", doc.ctaLabel)}</span><button type="button" className={styles.menu} aria-label={menu ? "Close menu" : "Open menu"} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X size={22} /> : <Menu size={22} />}</button></div></header>
    <main id="medical-content">
      {!path ? <><section className={styles.hero}><div><p className={styles.eyebrow}>{doc.eyebrow}</p><motion.h1 initial={false} animate={{ y: 0 }} whileInView={reduced ? undefined : { y: [8, 0] }} viewport={{ once: true }} transition={{ duration: .55 }}>{doc.headline}</motion.h1><p className={styles.intro}>{doc.intro}</p><div className={styles.actions}>{button("book", doc.ctaLabel)}{button("services", "Explore treatments", true)}</div><div className={styles.heroNotes}>{["A conversation first", "A plan around you", "Your own pace"].map(s => <p key={s}><Check size={16} aria-hidden="true" />{s}</p>)}</div></div><div className={styles.heroImage}>{photo(doc.heroImage, doc.gallery[0]?.alt || "African woman in an editorial skin-care portrait", true)}<span>{cinematic ? "INFORMED CHOICES. PERSONAL CONFIDENCE." : "PERSONAL CARE. AT EVERY AGE."}</span></div></section>
      <div className={styles.values}>{[Flower2, HeartHandshake, ClipboardList].map((Icon, i) => <div key={i}><Icon size={23} aria-hidden="true" /><div><h2>{doc.beauty!.philosophy[i] || "Personal care"}</h2><p>{["Space to explore what matters to you.", "Clear options, discussed together.", "Support for your next chapter."][i]}</p></div></div>)}</div>
      <section className={styles.section}><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>EXPLORE YOUR POSSIBILITIES</p><h2>{doc.offeringsTitle}</h2></div>{button("services", "All treatments", true)}</div>{treatmentCards}</section>{forest && <section className={styles.provider}><p className={styles.eyebrow}>MEET YOUR APPROACH TO CARE</p><div><h2>{doc.aboutTitle}</h2><p>{doc.aboutText}</p>{button("about", "Get to know our approach", true)}</div><div>{photo(doc.beauty!.aboutImage, "African healthcare professionals in conversation")}</div></section>}{journey}{questions}{request}</> : <>
      <section className={styles.pageHeading}><p className={styles.eyebrow}>{doc.brandName}</p><h1>{service?.title || note?.question || ({ about: doc.aboutTitle, services: doc.offeringsTitle, gallery: doc.galleryTitle, faqs: doc.faqTitle, book: "Let’s talk about you.", contact: "A warm welcome starts here." } as Record<string, string>)[path] || meta.title}</h1><p>{service?.description || note?.answer || meta.description}</p></section>
      {path === "services" && <section className={styles.section}>{treatmentCards}</section>}
      {path === "about" && <><section className={styles.about}><p>{doc.aboutText}</p><div>{doc.beauty!.philosophy.map(s => <p key={s}><Check size={18} aria-hidden="true" />{s}</p>)}</div></section>{approach}{questions}</>}
      {path === "faqs" && questions}
      {path === "gallery" && <section className={styles.section}><div className={styles.gallery}>{doc.gallery.map((p, i) => <figure key={i}>{photo(p.src, p.alt)}<figcaption>{p.alt}</figcaption></figure>)}</div>{preview && <p className={styles.small}>Editorial template photography. No before-and-after results are represented.</p>}</section>}
      {service && <><section className={styles.split}><div className={styles.roundImage}>{photo(service.image || doc.heroImage, service.title)}</div><div><p className={styles.eyebrow}>YOUR QUESTIONS COME FIRST</p><h2>A considered next step.</h2><p>{service.description}</p><ul className={styles.benefits}>{service.benefits?.map(b => <li key={b}><Check size={18} aria-hidden="true" />{b}</li>)}</ul>{service.price && <p>{service.price}</p>}{service.preparation && <p>{service.preparation}</p>}{button("book", doc.ctaLabel)}</div></section>{questions}</>}
      {note && <section className={styles.note}><p>{note.answer}</p>{button("contact", "Ask us a question")}</section>}
      {(path === "book" || path === "contact") && request}
      {path === "book" && businessSection && <section className={styles.section}>{businessSection}</section>}
      </>}
    </main>
    <footer className={styles.footer}><a className={styles.brand} href={route("")}>{doc.brandName}</a><p>{cinematic ? "A considered approach to personal confidence." : forest ? "Personal skin care. Clearly explained." : "Thoughtful care. A little more you."}</p><nav aria-label="All website pages">{websitePagePaths(template, doc).filter(Boolean).map(p => <a key={p} href={route(p)}>{doc.beauty!.pages.find(page => page.path === p)?.title.split(" | ")[0] || websitePageMeta(template, doc, p).title.split(" | ")[0]}</a>)}</nav><div className={styles.footerBottom}><span>© {new Date().getFullYear()} {doc.brandName}</span>{!hideBranding && <a href="https://jktl.com.ng" target="_blank" rel="noopener noreferrer">Built with JKTL <ArrowUpRight size={16} aria-hidden="true" /></a>}</div></footer>
  </div>;
}
