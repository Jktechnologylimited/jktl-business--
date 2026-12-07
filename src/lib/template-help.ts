export type TemplateHelpLink = { label: string; href: string };
export type TemplateHelpItem = {
  id: string;
  name: string;
  category: string;
  kind: string;
  sourceId?: string;
  pageType: "website" | "landing";
  summary: string;
  pages?: string[];
};
export type TemplateHelpContext = {
  template?: TemplateHelpItem;
  templates?: TemplateHelpItem[];
  topic?: string;
  previousQuestion?: string;
};
export type TemplateHelpAnswer = {
  reply: string;
  handoff: boolean;
  topic: string;
  links: TemplateHelpLink[];
};
const MAIN = "https://jktl.com.ng",
  BUSINESS = "https://business.jktl.com.ng";
export const TEMPLATE_CHAT_GREETING =
  "Hi, I’m President, JKTL’s template guide. Tell me about your business, or ask about the design you’re viewing. I can help you compare, edit and publish a free website, or request a person from JKTL.";
export const TEMPLATE_CHAT_QUESTIONS = [
  "Help me choose a template",
  "Are the templates free?",
  "What pages are included?",
  "How do I publish my free website?",
  "Talk to a human",
];
export function isTemplateHelpPath(path: string) {
  return (
    /^\/templates(?:\/[^/?#]+)?\/?$/.test(path) ||
    /^\/landing-pages\/?$/.test(path)
  );
}
export function templateHelpLinks(item: TemplateHelpItem): TemplateHelpLink[] {
  if (!/^[a-z0-9-]+$/.test(item.id)) return [];
  return [
    { label: `Preview ${item.name}`, href: `${MAIN}/templates/${item.id}` },
    {
      label: `Select ${item.name}`,
      href: `${BUSINESS}/login?template=${encodeURIComponent(item.id)}`,
    },
  ];
}
const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const websiteLink = {
  label: "Open my websites",
  href: BUSINESS + "/business/website",
};
const galleryLink = {
  label: "Browse all templates",
  href: MAIN + "/templates",
};

/** Public catalogue and approved guidance only: no account reads or model calls. */
export function templateHelpReply(
  question: string,
  context: TemplateHelpContext = {},
): TemplateHelpAnswer {
  const raw = normalize(question.trim().slice(0, 1500));
  const result = (
    reply: string,
    topic: string,
    links: TemplateHelpLink[] = [],
    handoff = false,
  ) => ({ reply, topic, links, handoff });
  let q = raw;
  if (
    /^(yes|ok|okay|go on|show me|how[?!.]*|how do i do (?:it|that)[?!.]*|what next[?!.]*)$/.test(
      q,
    ) &&
    context.topic
  )
    q =
      (
        {
          choose: "help me choose " + (context.previousQuestion || ""),
          preview: "mobile preview",
          publish: "publish my website",
          content: "edit photos and text",
          free: "are templates free",
          pages: "what pages are included",
          domain: "connect a domain",
        } as Record<string, string>
      )[context.topic] || q;
  const items = context.templates || [];
  const named = items.find(
    (t) =>
      ((!context.template || t.name.includes("—")) &&
        q.includes(normalize(t.name))) ||
      (t.id.includes("-") && new RegExp("\\b" + t.id + "\\b").test(q)),
  );
  const current = named || context.template;
  const select = current ? templateHelpLinks(current).slice(1) : [galleryLink];
  const choosing =
    /\b(recommend\w*|suggest\w*|choose|best|suit\w*|which template|i run|my business is|looking for)\b/.test(
      q,
    ) ||
    /\b(senior|home care|wealth|retirement|advisor|adviser)\b/.test(q) ||
    (context.topic === "choose" &&
      !/\b(how|pages?|publish|free|cost|photos?|thanks|thank you|hello|hi)\b/.test(
        q,
      ));
  if (
    /\b(human|person|agent|someone|escalat\w*)\b/.test(q) ||
    /\b(talk|speak|contact|reach)\b.*\bteam\b/.test(q)
  )
    return result(
      "I can pass your template question to the JKTL team. Add your name, email and a short description below, then send the request. We’ll include this template’s context; the chat transcript is optional. A team member can follow up by email. Replies are not instant.",
      "handoff",
      [],
      true,
    );
  if (/\b(password|otp|verification code|bank login|cvv)\b/.test(q))
    return result(
      "Use the secure JKTL Business sign-in or password-reset page. Don’t send passwords, verification codes or bank details in this chat. After signing in, return to your original Select Template link to keep the same design.",
      "account",
      [
        { label: "Sign in to Business", href: BUSINESS + "/login" },
        { label: "Reset my password", href: BUSINESS + "/forgot-password" },
      ],
    );
  if (
    /\b(error|broken|failed|failing|lost|stuck|not working|can.t|cannot|won.t)\b/.test(
      q,
    )
  )
    return result(
      "Keep a copy of your edits and note the exact error. Confirm the correct Business account and website before reloading. If a version conflict appears, keep your changes separately, reload the latest saved version and reapply only the edits still needed. A preview does not publish your site. Send the details below for help; never include passwords or verification codes.",
      "troubleshoot",
      [websiteLink],
      true,
    );
  if (
    /\b(upgrade\w*|existing|already|switch\w*)\b/.test(q) &&
    !/\b(domain|photos?|images?)\b/.test(q)
  )
    return result(
      "Keep using your existing JKTL Business account and selected template. An upgrade should retain your design; you do not need to choose a template again. Before replacing a published design, ask the team to guide you without losing your content.",
      "existing",
      [websiteLink],
      true,
    );
  if (
    !choosing &&
    /\b(pages?|multipage|multi.page|landing|difference|compare)\b/.test(q) &&
    !/\b(publish|save)\b/.test(q)
  ) {
    if (!current)
      return result(
        "A full website has separate pages for ongoing business information. A landing page focuses on one campaign or offer. Both can be previewed without signup. Open a design and ask again; I’ll describe its actual pages.",
        "pages",
        [galleryLink],
      );
    const pages = current.pages?.slice(0, 8).join(", ");
    return result(
      current.pageType === "landing"
        ? `${current.name} is a single-page landing design. Its sections sit on the same page; use a full website template if you need separate pages. You can preview it before selecting it.`
        : `${current.name} is a full, multi-page website.${pages ? " Its sample pages include " + pages + "." : " Explore the preview navigation to see the pages."} Sample pages, products and forms need your real information and configuration before launch.`,
      "pages",
      templateHelpLinks(current),
    );
  }
  if (choosing) {
    const originals = items.filter((t) => !t.sourceId || t.sourceId === t.id);
    const groups: [RegExp, string[], string?][] = [
      [
        /\b(senior|home care|elder|assisted living|retirement communit)/,
        ["clinic", "nonprofit", "consultancy"],
        "There isn’t a dedicated senior-home-care design in this catalogue yet. These existing starting points can be adapted with your genuine care services and team information.",
      ],
      [
        /\b(wealth|retirement|financial|insurance|advisor|adviser)/,
        ["consultancy", "law-firm", "real-estate"],
        "There isn’t a dedicated wealth-adviser design in this catalogue yet. These existing professional layouts are starting points; replace sample services and claims with your own approved information.",
      ],
      [
        /\b(spa|aesthetic|skin|anti.aging|cosmetic|beauty clinic)/,
        ["nacre-aesthetics", "lumivie-skin", "luneform-aesthetics"],
      ],
      [/\b(hair|salon|barber)/, ["lumi-atelier", "fleuri-locks", "salon-luxe"]],
      [
        /\b(beauty|nail|bridal|makeup)/,
        ["beauty-atelier", "nail-culture", "bridal-aura"],
      ],
      [
        /\b(law|legal|solicitor)/,
        ["law-firm-counsel", "family-law", "law-firm"],
      ],
      [
        /\b(coffee|cafe|restaurant|food)/,
        ["kora-coffee", "restaurant", "hotel"],
      ],
      [
        /\b(clinic|medical|dental|health|physio)/,
        ["clinic", "nacre-aesthetics", "med-spa"],
      ],
      [
        /\b(shop|store|fashion|clothing|jewellery|jewelry)/,
        ["dressmaker-atelier", "jewellery-luxe", "fashion"],
      ],
    ];
    const group = groups.find(([pattern]) => pattern.test(q));
    const dedicated = group?.[2]
      ? originals.filter((t) =>
          group[0].test(normalize(t.name + " " + t.category)),
        )
      : [];
    const matches = dedicated.length
      ? dedicated.slice(0, 3)
      : group
        ? group[1]
            .map((id) => items.find((t) => t.id === id))
            .filter((t): t is TemplateHelpItem => Boolean(t))
        : originals
            .filter((t) =>
              q
                .split(/\W+/)
                .filter((w) => w.length > 3)
                .some((w) => normalize(t.category + " " + t.name).includes(w)),
            )
            .slice(0, 3);
    if (!matches.length)
      return result(
        "What kind of business do you run, and do you want a full website or a single landing page? For example, tell me ‘medical spa, full website’ or ‘coffee shop, landing page’. You can compare designs freely before creating an account.",
        "choose",
        [galleryLink],
      );
    return result(
      `${(!dedicated.length && group?.[2]) || "These existing templates are worth comparing for your business:"}\n\n${matches.map((t) => `${t.name} — ${t.pageType === "landing" ? "single landing page" : "full website"}`).join("\n")}\n\nOpen a preview first. Select a template only when you’re ready to sign in and edit.`,
      "choose",
      matches.map((t) => templateHelpLinks(t)[0]),
    );
  }
  if (/\b(bookings?|appointments?|enquiry|contact form|book online)\b/.test(q))
    return result(
      "Preview forms and booking buttons show how the design looks; they do not create a live booking, submit a real enquiry or charge anyone. After selecting the template, add your actual services and contact details in Business, then configure and test the supported enquiry or booking flow before publishing. A template alone does not activate a payment gateway.",
      "forms",
      [...select, websiteLink],
    );
  if (
    /\b(photo\w*|image\w*|logo\w*|picture\w*|colour\w*|color\w*|content|text|customi[sz]\w*)\b/.test(
      q,
    )
  )
    return result(
      `${current ? "For " + current.name + ", select the design and open the website editor in JKTL Business." : "Select a design, then open the website editor in JKTL Business."} Replace the sample text, logo, services and photos with your own. Use images you have permission to publish and genuine customer reviews. Check desktop and mobile, save, then publish. Previewing a template does not alter an existing website.`,
      "content",
      select,
    );
  if (/\b(mobile|desktop|phone|responsive|preview|view)\b/.test(q))
    return result(
      `${current ? "You’re viewing " + current.name + ". " : ""}Use View in the gallery to explore without signing up. Switch between the desktop and mobile icons in the preview toolbar. On a phone the preview uses the available screen width. Explore the navigation, then use Select Template when ready; your exact selection goes through sign-in.`,
      "preview",
      current ? templateHelpLinks(current) : [galleryLink],
    );
  if (/\b(blank|empty|scratch)\b/.test(q))
    return result(
      "Choose Blank templates in the Type filter, then select a blank website or blank landing page. A blank design intentionally starts empty. Add your content and check desktop/mobile before publishing.",
      "blank",
      items
        .filter((t) => t.kind === "blank")
        .map((t) => templateHelpLinks(t)[0])
        .concat(galleryLink),
    );
  if (/\b(publish\w*|save\w*|live|online|subdomain|address)\b/.test(q))
    return result(
      "In JKTL Business, open Website and select the site you want to edit. Replace sample content and check desktop/mobile. Save, choose an available JKTL website address, then publish. Open the published website link to check it. A preview or unsaved draft is not live; you do not need to buy a custom domain to start.",
      "publish",
      [...select, websiteLink],
    );
  if (/\b(domain|dns|\.com|\.ng)\b/.test(q))
    return result(
      "You can start on a free JKTL address. A custom domain is optional and has separate registration and renewal prices. If you own a domain already, confirm who manages its DNS and email before changing records. This chat cannot confirm availability, register a name or verify a payment.",
      "domain",
      [
        { label: "Explore domains", href: MAIN + "/products/domains" },
        { label: "Manage my domains", href: BUSINESS + "/business/domains" },
      ],
    );
  if (/\b(free|cost|price|pricing|pay|card)\b/.test(q))
    return result(
      "You can explore templates without an account and start a free website on a JKTL address. Sign up only when you select and edit a design. You do not need to buy a custom domain to start. Optional domains, email and paid services have separate charges; check the current plans rather than relying on a price quoted in chat.",
      "free",
      [...select, { label: "See current plans", href: MAIN + "/pricing" }],
    );
  if (/\b(invoice|invoicing|payments)\b/.test(q))
    return result(
      "Your website belongs to a JKTL Business account, where you can also use invoicing and payment tools. A template does not automatically activate payment collection or business-bank details. Complete the required account setup and review checkout fees before accepting payments.",
      "business",
      [{ label: "Open JKTL Business", href: BUSINESS + "/login" }],
    );
  if (
    current &&
    (named || /\b(this|included|about|features|design|template)\b/.test(q))
  )
    return result(
      `${current.name} is a ${current.pageType === "landing" ? "single-page landing design" : "multi-page website"} in ${current.category}. ${current.summary}\n\nExplore the sample pages, then select the design when you’re ready to add your business’s real content.`,
      "pages",
      templateHelpLinks(current),
    );
  if (
    /\b(template\w*|select|edit|start|signup|sign up|login|sign in|website|industry)\b/.test(
      q,
    )
  )
    return result(
      "Browse by Type or Industry, or search for your business. View lets you compare designs freely. Select Template takes you to JKTL Business with that design selected. Use your existing account or create one, replace sample content and review before publishing.",
      "select",
      select,
    );
  if (/^(hi|hello|hey)[!.\s]*$/.test(q))
    return result(
      TEMPLATE_CHAT_GREETING,
      "welcome",
      current ? templateHelpLinks(current) : [galleryLink],
    );
  if (/^(thanks|thank you|great|perfect)[!.\s]*$/.test(q))
    return result(
      "You’re welcome. You can keep exploring the preview or select the design when you’re ready. What would you like to check next?",
      "welcome",
      select,
    );
  return result(
    "I don’t have a verified template guide for that question. I can help you choose, compare, edit or publish a free JKTL website. If you need more help, send the JKTL team a request below; I haven’t submitted anything on your behalf.",
    "handoff",
    [galleryLink],
    true,
  );
}
