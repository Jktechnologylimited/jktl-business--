import { useState, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight, Plus } from "lucide-react";
import { beautyServiceSlug, type WebsiteDocument } from "@/lib/website-templates";
import styles from "./MedicalWebsite.module.css";

type Presentation = {
  document: WebsiteDocument;
  route: (path: string) => string;
  photo: (src: string, alt: string, eager?: boolean) => ReactNode;
  button: (path: string, label: string, secondary?: boolean) => ReactNode;
};

/** Distinct compositions, with the ordinary editable content and service routes. */
export function MedicalStarterTreatments({ document: doc, route, photo }: Omit<Presentation, "button">) {
  if (doc.medicalVariant === "soma") return (
    <div className={styles.wellnessTreatments}>
      {doc.offerings.map((service, i) => (
        <details key={beautyServiceSlug(service, i)} open={i === 0 || undefined}>
          <summary><span className={styles.treatmentNumber}>{String(i + 1).padStart(2, "0")}</span><h3>{service.title}</h3><Plus size={21} aria-hidden="true" /></summary>
          <div className={styles.wellnessTreatmentBody}>
            <div>{photo(service.image ?? doc.heroImage, service.title)}</div>
            <div><p>{service.description}</p>{service.price && <p>{service.price}</p>}<a href={route("services/" + beautyServiceSlug(service, i))}>Explore treatment <ArrowUpRight size={17} aria-hidden="true" /></a></div>
          </div>
        </details>
      ))}
    </div>
  );
  return (
    <div className={doc.medicalVariant === "verve" ? styles.clinicalTreatments : styles.editorialTreatments}>
      {doc.offerings.map((service, i) => (
        <article key={beautyServiceSlug(service, i)}>
          <div className={styles.treatmentPhoto}>{photo(service.image ?? doc.heroImage, service.title)}</div>
          <div className={styles.treatmentCopy}>
            <span className={styles.treatmentNumber}>{String(i + 1).padStart(2, "0")} / CARE OPTIONS</span>
            <h3>{service.title}</h3><p>{service.description}</p>{service.price && <p>{service.price}</p>}
            <a href={route("services/" + beautyServiceSlug(service, i))}>Explore treatment <ArrowUpRight size={17} aria-hidden="true" /></a>
          </div>
        </article>
      ))}
    </div>
  );
}

export function MedicalStarterHome({ document: doc, route, photo, button, questions, request, journey }: Presentation & {
  questions: ReactNode; request: ReactNode; journey: ReactNode;
}) {
  const [selectedCare, setSelectedCare] = useState(0);
  const selected = doc.offerings[selectedCare] || doc.offerings[0];
  const treatments = <MedicalStarterTreatments document={doc} route={route} photo={photo} />;
  if (doc.medicalVariant === "aurelia") return (
    <div data-medical-composition="editorial-spread">
      <section className={styles.editorialHero}>
        <p className={styles.eyebrow}>{doc.eyebrow}</p><h1>{doc.headline}</h1>
        <div className={styles.editorialHeroGrid}>
          <div className={styles.editorialIntroduction}>
            <p>{doc.intro}</p><div className={styles.actions}>{button("book", doc.ctaLabel)}</div>
            <a className={styles.textLink} href={route("services")}>Explore treatments <ArrowRight size={17} aria-hidden="true" /></a>
            <p className={styles.editorialCaption}>{doc.beauty?.philosophy[0]}</p>
          </div>
          <figure className={styles.editorialPortrait}>
            {photo(doc.heroImage, doc.gallery[0]?.alt || "Editorial skin-care portrait", true)}
            <figcaption>{doc.beauty?.philosophy[1]}</figcaption>
          </figure>
        </div>
      </section>
      <section className={styles.editorialStatement}>
        <p className={styles.eyebrow}>THE ART OF CONSIDERED CARE</p><h2>{doc.aboutTitle}</h2><p>{doc.aboutText}</p>
        {button("about", "Discover our approach", true)}
      </section>
      <section className={styles.editorialCollection}>
        <div className={styles.editorialCollectionHeading}><p className={styles.eyebrow}>YOUR PERSONAL COLLECTION OF CARE</p><h2>{doc.offeringsTitle}</h2></div>
        {treatments}
      </section>
      <section className={styles.editorialProcess}>
        <div>{photo(doc.beauty?.aboutImage ?? doc.heroImage, "Editorial photograph illustrating personal care")}</div>
        <div><p className={styles.eyebrow}>AT YOUR OWN PACE</p><h2>{doc.featureTitle}</h2><p>{doc.featureText}</p>
          <ol>{doc.featureItems.map((step, i) => <li key={i}><span>{String(i + 1).padStart(2, "0")}</span>{step}</li>)}</ol>
        </div>
      </section>
      {questions}{request}
    </div>
  );
  if (doc.medicalVariant === "verve") return (
    <div data-medical-composition="consultation-studio">
      <section className={styles.clinicalHero}>
        <div className={styles.clinicalIntroduction}>
          <p className={styles.eyebrow}>{doc.eyebrow}</p><h1>{doc.headline}</h1><p>{doc.intro}</p>
          <div className={styles.actions}>{button("book", doc.ctaLabel)}{button("about", "Our approach", true)}</div>
          <ul className={styles.clinicalPrinciples}>{doc.beauty?.philosophy.map(value => <li key={value}>{value}</li>)}</ul>
        </div>
        <div className={styles.clinicalCarePanel}>
          <div className={styles.clinicalCarePhoto}>{photo(doc.heroImage, doc.gallery[0]?.alt || "Editorial healthcare portrait", true)}</div>
          <div className={styles.clinicalCareContent}>
            <p className={styles.eyebrow}>FIND YOUR STARTING POINT</p>
            <div className={styles.careChoices} role="group" aria-label="Explore consultation options">
              {doc.offerings.map((service, i) => <button type="button" key={beautyServiceSlug(service, i)} aria-pressed={selectedCare === i} onClick={() => setSelectedCare(i)}>{service.title}</button>)}
            </div>
            {selected && <div className={styles.clinicalCareAnswer} aria-live="polite">
              <h2>{selected.title}</h2><p>{selected.description}</p>
              <a href={route("services/" + beautyServiceSlug(selected, Math.min(selectedCare, doc.offerings.length - 1)))}>Explore treatment <ArrowUpRight size={17} aria-hidden="true" /></a>
            </div>}
          </div>
        </div>
      </section>
      <section className={styles.clinicalPathway}>
        <div className={styles.clinicalSectionHeading}><p className={styles.eyebrow}>A CLEAR WAY FORWARD</p><h2>{doc.featureTitle}</h2><p>{doc.featureText}</p></div>
        <ol>{doc.featureItems.map((step, i) => <li key={i}><span>{String(i + 1).padStart(2, "0")}</span><p>{step}</p></li>)}</ol>
      </section>
      <section className={styles.clinicalCollection}>
        <div className={styles.clinicalSectionHeading}><p className={styles.eyebrow}>CARE, EXPLAINED</p><h2>{doc.offeringsTitle}</h2></div>{treatments}
      </section>
      {questions}{request}
    </div>
  );
  return (
    <div data-medical-composition="wellness-journal">
      <section className={styles.wellnessHero}>
        <div className={styles.wellnessIntroduction}>
          <p className={styles.eyebrow}>{doc.eyebrow}</p><h1>{doc.headline}</h1><p>{doc.intro}</p>
          <div className={styles.actions}>{button("book", doc.ctaLabel)}</div>
          <a className={styles.textLink} href={route("services")}>Find your starting point <ArrowRight size={17} aria-hidden="true" /></a>
        </div>
        <div className={styles.wellnessPortraits}>
          <div className={styles.wellnessMainPortrait}>{photo(doc.heroImage, doc.gallery[0]?.alt || "Editorial wellness portrait", true)}</div>
          <div className={styles.wellnessPortraitRail}>
            {doc.gallery.slice(1, 3).map((image, i) => <figure key={i}>{photo(image.src, image.alt)}</figure>)}
            <span>{doc.beauty?.philosophy[0]}</span>
          </div>
        </div>
      </section>
      <section className={styles.wellnessLetter}>
        <p className={styles.eyebrow}>A NOTE ON OUR APPROACH</p><h2>{doc.aboutTitle}</h2><p>{doc.aboutText}</p>
        <div>{doc.beauty?.philosophy.map(value => <span key={value}>{value}</span>)}</div>{button("about", "Get to know us", true)}
      </section>
      <section className={styles.wellnessCollection}>
        <div><p className={styles.eyebrow}>SOMETHING PERSONAL TO YOU</p><h2>{doc.offeringsTitle}</h2><p>{doc.featureText}</p></div>{treatments}
      </section>
      {journey}{questions}{request}
    </div>
  );
}
