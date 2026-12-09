import { ArrowUpRight } from "lucide-react";
import type { PublicReview } from "@/lib/reviews/model";

// Published JKTL case studies. These are JKTL projects, not the demo owner's work.
const projects = [
  {
    slug: "kk-ubani-and-co",
    name: "K.K. Ubani & Co.",
    category: "Legal",
    summary: "A business website and business email for K.K. Ubani & Co.",
  },
  {
    slug: "nej",
    name: "NEJ",
    category: "Fashion",
    summary: "A business website and e-commerce for NEJ.",
  },
  {
    slug: "cecilia-learning-academy",
    name: "Cecilia Learning Academy",
    category: "Education",
    summary: "A school website and portal for Cecilia Learning Academy.",
  },
];

export function DemoProof({ reviews = [] }: { reviews?: PublicReview[] }) {
  return (
    <footer
      aria-labelledby="jktl-demo-work"
      className="mt-8 rounded-2xl border border-border bg-paper p-5 sm:p-8"
    >
      <p className="text-xs font-semibold uppercase tracking-widest text-primary-strong">
        Built by JKTL
      </p>
      <h2 id="jktl-demo-work" className="mt-2 text-2xl font-semibold text-ink">
        Some of our client work
      </h2>
      <p className="mt-3 max-w-2xl text-sm leading-7 text-ink-muted">
        Explore completed JKTL projects. These businesses are JKTL clients,
        separate from the demonstration above.
      </p>
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {projects.map((project) => (
          <article
            key={project.slug}
            className="min-w-0 overflow-hidden rounded-xl border border-border bg-background"
          >
            {/* Existing public screenshots; lazy loading avoids loading them before the demo. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`https://jktl.com.ng/case-studies/${project.slug}.png`}
              alt={`${project.name} website homepage`}
              width={1200}
              height={807}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="aspect-[1200/807] w-full border-b border-border object-cover object-top"
            />
            <div className="p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                {project.category}
              </p>
              <h3 className="mt-2 text-lg font-semibold text-ink">
                <a
                  href={`https://jktl.com.ng/case-studies/${project.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  referrerPolicy="no-referrer"
                  className="inline-flex items-start gap-2 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                >
                  {project.name}
                  <ArrowUpRight aria-hidden="true" size={18} className="mt-1 shrink-0" />
                  <span className="sr-only"> — view project in a new tab</span>
                </a>
              </h3>
              <p className="mt-3 text-sm leading-7 text-ink-muted">{project.summary}</p>
            </div>
          </article>
        ))}
      </div>
      {reviews.length > 0 && (
        <section aria-labelledby="jktl-demo-reviews" className="mt-8 border-t border-border pt-8">
          <h2 id="jktl-demo-reviews" className="text-xl font-semibold text-ink">
            What JKTL customers say
          </h2>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {reviews.slice(0, 3).map((review) => (
              <figure key={review.id} className="min-w-0 rounded-xl border border-border bg-background p-5">
                <blockquote className="whitespace-pre-wrap break-words text-sm leading-7 text-ink">
                  {review.quote}
                </blockquote>
                <figcaption className="mt-4 break-words text-sm text-ink-muted">
                  <span className="block font-semibold text-ink">{review.display_name}</span>
                  {review.company}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
      <p className="mt-8 border-t border-border pt-5 text-xs leading-6 text-ink-muted">
        This JKTL showcase is part of the private preview. It is not added to the client’s published website.
      </p>
    </footer>
  );
}
