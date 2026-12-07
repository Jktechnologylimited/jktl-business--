"use client";
import { TemplateCanvas } from "@/components/templates/TemplateCanvas";
import {
  getWebsiteTemplate,
  type WebsiteDocument,
} from "@/lib/website-templates";
export function SharedWebsitePreview({
  name,
  templateId,
  document,
}: {
  name: string;
  templateId: string;
  document: WebsiteDocument;
}) {
  const template = getWebsiteTemplate(templateId);
  if (!template) return null;
  return (
    <div className="mx-auto max-w-[1500px] p-3 sm:p-6">
      <header className="mb-5 rounded-xl border border-border bg-paper p-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary-strong">
          JKTL website preview
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-ink">{name}</h1>
        <p className="mt-3 text-sm leading-7 text-ink-muted">
          Explore the pages and switch between desktop and mobile. This is a
          draft preview; forms, payments and external links are disabled.
          Account access is provided separately.
        </p>
      </header>
      <TemplateCanvas
        template={template}
        document={document}
        contact={{}}
        readOnly
        allowNavigation
        title={`${name} — website preview`}
      />
    </div>
  );
}
