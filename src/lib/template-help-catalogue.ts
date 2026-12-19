import {
  selectableWebsiteTemplates,
  getWebsiteTemplate,
  templatePageKind,
  websitePagePaths,
  websitePageMeta,
} from "./website-templates";
import type { TemplateHelpContext, TemplateHelpItem } from "./template-help";

const info = (t: (typeof selectableWebsiteTemplates)[number]): TemplateHelpItem => ({
  id: t.id,
  name: t.name,
  category: t.category,
  kind: t.kind || templatePageKind(t),
  sourceId: t.sourceId,
  pageType: templatePageKind(t),
  summary: t.document.intro.slice(0, 500),
});
// Loaded after the visitor opens help. No request, database read or private data.
export function templateHelpContext(pathname: string): TemplateHelpContext {
  const id = pathname.match(/^\/templates\/([a-z0-9-]+)\/?$/)?.[1],
    current = id ? getWebsiteTemplate(id) : undefined;
  return {
    templates: selectableWebsiteTemplates.map(info),
    template: current
      ? {
          ...info(current),
          pages: websitePagePaths(current, current.document)
            .filter((path) => !path.includes("/"))
            .map((path) =>
              path
                ? websitePageMeta(
                    current,
                    current.document,
                    path,
                  ).title.replace(/\s*[|—].*$/, "")
                : "Home",
            ),
        }
      : undefined,
  };
}
