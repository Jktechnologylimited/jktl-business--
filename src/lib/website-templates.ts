// This catalogue and renderer are mirrored in JKTL Main and JKTL Business.
// All names and content are original demonstration material, not live client sites.
export type TemplateLayout =
  | "editorial"
  | "community"
  | "campus"
  | "stage"
  | "wellness"
  | "portrait"
  | "industrial"
  | "hospitality"
  | "catalogue"
  | "minimal"
  | "studio";
export type BeautyContent = {
  design?:
    | "atelier"
    | "luxe"
    | "barber"
    | "spa"
    | "bridal"
    | "nail"
    | "extensions"
    | "tress"
    | "tattoo";
  version: 2;
  demoContent: boolean;
  aboutImage: string;
  philosophy: string[];
  stylists: { name: string; role: string; bio: string; image: string }[];
  hours: { day: string; hours: string }[];
  contact: {
    phone: string;
    email: string;
    address: string;
    whatsapp: string;
    mapUrl: string;
  };
  pages: { path: string; title: string; description: string }[];
  guestSpots?: {
    city: string;
    studio: string;
    dates: string;
    description: string;
    image: string;
  }[];
  comparison?: {
    leftImage: string;
    rightImage: string;
    leftLabel: string;
    rightLabel: string;
    caption: string;
  };
};
export type WebsiteOffering = {
  title: string;
  description: string;
  slug?: string;
  category?: string;
  duration?: string;
  price?: string;
  image?: string;
  benefits?: string[];
  preparation?: string;
};
export type WebsiteDocument = {
  design?: "legal" | "dressmaker" | "jewellery" | "cosmetics" | "medical" | "coffee";
  legalVariant?: "family";
  medicalVariant?: "forest" | "cinematic" | "aurelia" | "verve" | "soma";
  /** New starter compositions opt in; saved customer documents retain their original layout. */
  medicalLayoutVersion?: 2;
  aboutImage?: string;
  demoContent?: boolean;
  beauty?: BeautyContent;
  version: 1;
  blank?: boolean;
  logoUrl?: string;
  /** Optional accessible descriptions for customer-uploaded or existing images. */
  imageMetadata?: Record<string, { alt: string }>;
  contactDetails?: WebsiteContactDetails;
  /** Customer-configured click-to-chat. This never enables API messaging or AI. */
  whatsapp?: WebsiteWhatsAppSettings;
  serviceAreas?: string[];
  socials?: { platform: string; url: string }[];
  reviews?: { name: string; quote: string; rating: number }[];
  seoTitle?: string;
  seoDescription?: string;
  brandName: string;
  eyebrow: string;
  headline: string;
  intro: string;
  ctaLabel: string;
  accent: string;
  paper: string;
  ink: string;
  heroImage: string;
  aboutTitle: string;
  aboutText: string;
  offeringsTitle: string;
  offerings: WebsiteOffering[];
  galleryTitle: string;
  gallery: { src: string; alt: string; category?: string }[];
  featureTitle: string;
  featureText: string;
  featureItems: string[];
  faqTitle: string;
  faqs: { question: string; answer: string }[];
  contactTitle: string;
  contactText: string;
};
export type WebsiteTemplate = {
  kind?: "website" | "landing" | "blank";
  sourceId?: string;
  edition?: string;
  id: string;
  name: string;
  category: string;
  layout: TemplateLayout;
  sectionOrder: string[];
  document: WebsiteDocument;
};
export type WebsiteContactDetails = Partial<Record<"email" | "phone" | "address" | "city" | "state", string>>;
export type WebsiteIdentity = WebsiteContactDetails & { brandName?: string; logoUrl?: string };
export function websiteImageAlt(document: WebsiteDocument, url: string, fallback: string) {
  return document.imageMetadata?.[url]?.alt ?? fallback;
}
export type WebsiteWhatsAppSettings = {
  enabled: boolean;
  number: string;
  placement: "left" | "right";
  message: string;
  contactButton: boolean;
  contextualEnquiries: boolean;
  availabilityNote: string;
};

/** Accept Nigerian national mobiles or explicit international numbers; never guess another country's code. */
export function normalizeWebsiteWhatsAppNumber(raw: string): string | null {
  if (typeof raw !== "string" || raw.length > 40 || !/^[+\d () .-]*$/.test(raw)) return null;
  const input = raw.trim();
  const digits = input.replace(/\D/g, "");
  if (!digits || (input.includes("+") && !input.startsWith("+")) || (input.match(/\+/g)?.length || 0) > 1) return null;
  if (/^0[789]\d{9}$/.test(digits)) return "234" + digits.slice(1);
  if (/^[789]\d{9}$/.test(digits) && !input.startsWith("+")) return "234" + digits;
  if (/^234[789]\d{9}$/.test(digits)) return digits;
  if (input.startsWith("+") && /^[1-9]\d{7,14}$/.test(digits)) return digits;
  if (/^00[1-9]\d{7,14}$/.test(digits)) return digits.slice(2);
  return null;
}

export function parseWebsiteWhatsAppSettings(raw: unknown): WebsiteWhatsAppSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("Please check WhatsApp settings.");
  const value = raw as Record<string, unknown>;
  if (typeof value.enabled !== "boolean" || typeof value.number !== "string" || value.number.length > 40 || !["left", "right"].includes(String(value.placement)) || typeof value.contactButton !== "boolean" || typeof value.contextualEnquiries !== "boolean") throw Error("Please check WhatsApp settings.");
  const string = (key: string, max: number) => {
    if (typeof value[key] !== "string" || value[key].length > max || /[\u0000-\u001f<>]/.test(value[key])) throw Error("Please check the WhatsApp message and availability note.");
    return value[key].trim();
  };
  const number = value.number.trim();
  if ((number || value.enabled) && !normalizeWebsiteWhatsAppNumber(number)) throw Error("Please enter a valid WhatsApp number, including its country code.");
  return { enabled: value.enabled, number, placement: value.placement as "left" | "right", message: string("message", 500), contactButton: value.contactButton, contextualEnquiries: value.contextualEnquiries, availabilityNote: string("availabilityNote", 240) };
}

/** Only an explicitly configured merchant WhatsApp number is eligible. A login or general phone is not consent. */
export function websiteWhatsAppSettings(document: WebsiteDocument): WebsiteWhatsAppSettings {
  if (document.whatsapp) return document.whatsapp;
  const number = document.beauty?.contact.whatsapp || "";
  return { enabled: Boolean(normalizeWebsiteWhatsAppNumber(number)), number, placement: "left", message: "", contactButton: true, contextualEnquiries: true, availabilityNote: "" };
}

export function websiteWhatsAppMessage(document: WebsiteDocument, context?: { kind: "service" | "product" | "appointment"; title?: string }): string {
  const settings = websiteWhatsAppSettings(document);
  const brand = document.brandName.trim();
  if (settings.contextualEnquiries && context) {
    const title = context.title?.trim();
    if (context.kind === "appointment") return `Hello${brand ? " " + brand : ""}, I'd like to request an appointment${title ? " for " + title : ""}. Please let me know the next steps.`;
    if (title) return `Hello${brand ? " " + brand : ""}, I'm interested in ${title}. Could you share more information?`;
  }
  return settings.message || `Hello${brand ? " " + brand : ""}, I found your website and would like to make an enquiry.`;
}

export function websiteWhatsAppHref(document: WebsiteDocument, context?: Parameters<typeof websiteWhatsAppMessage>[1]): string | null {
  const settings = websiteWhatsAppSettings(document);
  const number = normalizeWebsiteWhatsAppNumber(settings.number);
  return settings.enabled && number ? `https://wa.me/${number}?text=${encodeURIComponent(websiteWhatsAppMessage(document, context))}` : null;
}
const seeds = [
  {
    id: "law-firm",
    name: "Law Firm",
    category: "Legal & Professional",
    brand: "Aster Legal",
    layout: "editorial",
    accent: "#8d6339",
    paper: "#f5f1e9",
    ink: "#222722",
    photo: 5668473,
    eyebrow: "Counsel with perspective.",
    headline: "Clear thinking for the decisions that matter.",
    intro: "Practical legal support, built around your next chapter.",
    aboutTitle: "A considered approach to legal work.",
    aboutText:
      "We listen carefully, explain your options clearly and help you decide what comes next. Our practice brings a thoughtful, personal approach to business and private matters.",
    offers: [
      {
        title: "Business & commercial",
        description:
          "Contracts and practical guidance for the way your business works.",
      },
      {
        title: "Property matters",
        description: "Support for transactions, leases and property decisions.",
      },
      {
        title: "Private client",
        description:
          "Thoughtful advice for the personal matters that deserve care.",
      },
    ],
    steps: [
      "Understand your priorities",
      "Explore the available options",
      "Agree a clear next step",
    ],
    order: ["offerings", "about", "gallery", "feature", "faq"],
  },
  {
    id: "church",
    name: "Church & Ministry",
    category: "Faith & Community",
    brand: "The Gathering",
    layout: "community",
    accent: "#9a653c",
    paper: "#fbf7ef",
    ink: "#28332e",
    photo: 208315,
    eyebrow: "There is a place for you.",
    headline: "Faith. Community. A new beginning.",
    intro: "A welcoming place to worship, grow and share life together.",
    aboutTitle: "A community that walks together.",
    aboutText:
      "Whether you are exploring faith or looking for a church to call home, you are welcome here. Discover the gatherings and community life that bring us together.",
    offers: [
      {
        title: "Worship gatherings",
        description: "A place to pause, reflect and worship together.",
      },
      {
        title: "Community groups",
        description: "Build friendships and explore faith in smaller groups.",
      },
      {
        title: "Serve together",
        description: "Find meaningful ways to support people in our community.",
      },
    ],
    steps: [
      "Plan your first visit",
      "Connect with a group",
      "Find a place to serve",
    ],
    order: ["about", "offerings", "feature", "gallery", "faq"],
  },
  {
    id: "school",
    name: "School & Academy",
    category: "Education",
    brand: "Oakfield Academy",
    layout: "campus",
    accent: "#1c5547",
    paper: "#faf8f0",
    ink: "#152d27",
    photo: 207692,
    eyebrow: "Curiosity starts here.",
    headline: "A brighter path to learning.",
    intro:
      "A school community where questions are welcome and every next step matters.",
    aboutTitle: "Learning with purpose.",
    aboutText:
      "We bring thoughtful teaching, creative experiences and a caring community together. Explore our approach to learning and find the information your family needs to get started.",
    offers: [
      {
        title: "Early years",
        description: "A warm introduction to discovery, play and learning.",
      },
      {
        title: "Primary learning",
        description:
          "Build foundations through a balanced, engaging programme.",
      },
      {
        title: "Beyond the classroom",
        description: "Space for interests, creativity and wider experiences.",
      },
    ],
    steps: [
      "Explore our approach",
      "Meet the school community",
      "Ask about admissions",
    ],
    order: ["gallery", "about", "offerings", "feature", "faq"],
  },
  {
    id: "music-label",
    name: "Music Label & Artist",
    category: "Music & Creative",
    brand: "Afterhours Records",
    layout: "stage",
    accent: "#cbff65",
    paper: "#12131a",
    ink: "#faf8f1",
    photo: 164938,
    eyebrow: "Independent sound. Unlimited possibility.",
    headline: "Made to be heard.",
    intro:
      "A home for original voices, new releases and the culture around them.",
    aboutTitle: "Sound with a point of view.",
    aboutText:
      "We work at the intersection of music, identity and creative collaboration. Get to know the projects and people shaping our sound.",
    offers: [
      {
        title: "Artist development",
        description:
          "Shape the sound, story and creative direction of a project.",
      },
      {
        title: "New releases",
        description:
          "Discover current projects and the ideas behind the music.",
      },
      {
        title: "Creative collaborations",
        description: "Connect music with the people and platforms it deserves.",
      },
    ],
    steps: [
      "Discover the sound",
      "Explore the creative work",
      "Start a conversation",
    ],
    order: ["offerings", "about", "gallery", "feature", "faq"],
  },
  {
    id: "med-spa",
    name: "Med Spa & Aesthetics",
    category: "Beauty & Wellness",
    brand: "Still Aesthetics",
    layout: "wellness",
    accent: "#80655c",
    paper: "#f5eee9",
    ink: "#39312f",
    photo: 3738349,
    eyebrow: "Carefully considered care.",
    headline: "Feel more like yourself.",
    intro: "A calm space to explore your skincare and aesthetic care options.",
    aboutTitle: "Care begins with a conversation.",
    aboutText:
      "Every person has different priorities. We take time to understand yours, explain the available services and help you make an informed decision.",
    offers: [
      {
        title: "Skin consultations",
        description: "Discuss your skin concerns, goals and available options.",
      },
      {
        title: "Facial treatments",
        description: "Explore care designed around your individual needs.",
      },
      {
        title: "Aftercare guidance",
        description:
          "Understand what comes next and how to care for your skin.",
      },
    ],
    steps: [
      "Share your goals",
      "Discuss suitable options",
      "Make an informed choice",
    ],
    order: ["about", "offerings", "feature", "gallery", "faq"],
  },
  {
    id: "hair-salon",
    name: "Hair Salon & Beauty",
    category: "Beauty & Wellness",
    brand: "Atelier Hair",
    layout: "portrait",
    accent: "#8c3e2b",
    paper: "#f8f2e9",
    ink: "#35251f",
    photo: 3993330,
    eyebrow: "Your next good hair day.",
    headline: "Beautiful hair. Your way.",
    intro:
      "Considered cuts, colour and styling, with room to make it personal.",
    aboutTitle: "A little time for you.",
    aboutText:
      "A salon visit should feel like a moment to yourself. Tell us what you have in mind and we will help you find a style that feels like you.",
    offers: [
      {
        title: "Cut & shape",
        description: "A fresh perspective on a cut that works for you.",
      },
      {
        title: "Colour & care",
        description: "Explore colour and a routine that supports your hair.",
      },
      {
        title: "Occasion styling",
        description: "Bring your look together for an important moment.",
      },
    ],
    steps: [
      "Find your inspiration",
      "Talk through your look",
      "Plan your salon visit",
    ],
    order: ["gallery", "about", "offerings", "feature", "faq"],
  },
  {
    id: "construction",
    name: "Construction & Engineering",
    category: "Property & Services",
    brand: "Foundry Build",
    layout: "industrial",
    accent: "#e77c32",
    paper: "#f3f1e9",
    ink: "#242b2d",
    photo: 1216589,
    eyebrow: "Built on clear thinking.",
    headline: "Bring the plan to life.",
    intro:
      "From early conversations to the details on site, keep your project moving.",
    aboutTitle: "A practical approach to building.",
    aboutText:
      "Good projects start with a clear brief. We bring planning, communication and attention to detail together to help clients take the next step.",
    offers: [
      {
        title: "Project planning",
        description:
          "Define the brief, priorities and requirements of your project.",
      },
      {
        title: "Build & renovation",
        description:
          "Coordinate practical work around an agreed project scope.",
      },
      {
        title: "Project support",
        description:
          "Keep track of decisions, progress and the details that matter.",
      },
    ],
    steps: [
      "Discuss your project",
      "Define the scope",
      "Plan the next milestone",
    ],
    order: ["offerings", "about", "gallery", "feature", "faq"],
  },
  {
    id: "real-estate",
    name: "Real Estate & Property",
    category: "Property & Services",
    brand: "Westhaven Living",
    layout: "editorial",
    accent: "#456a57",
    paper: "#f5f3eb",
    ink: "#26372c",
    photo: 106399,
    eyebrow: "Find a place that fits.",
    headline: "A new address. A new chapter.",
    intro:
      "Explore spaces, ask the right questions and take your next property step.",
    aboutTitle: "Property, with a personal perspective.",
    aboutText:
      "A place is more than a floor plan. We help you think through location, lifestyle and the details behind your next move.",
    offers: [
      {
        title: "Find a home",
        description:
          "Explore the spaces and locations that suit your priorities.",
      },
      {
        title: "Property viewings",
        description: "Arrange a closer look and discuss the details.",
      },
      {
        title: "Owners & landlords",
        description: "Talk through your property and the support you need.",
      },
    ],
    steps: [
      "Tell us what matters",
      "Explore your options",
      "Arrange a conversation",
    ],
    order: ["about", "offerings", "feature", "gallery", "faq"],
  },
  {
    id: "restaurant",
    name: "Restaurant & Café",
    category: "Food & Hospitality",
    brand: "Terra Table",
    layout: "hospitality",
    accent: "#a85032",
    paper: "#fcf5e9",
    ink: "#3a2c23",
    photo: 262978,
    eyebrow: "Good food. Better company.",
    headline: "Make time for the table.",
    intro:
      "A place for easy conversations, generous plates and the moments in between.",
    aboutTitle: "A neighbourhood table.",
    aboutText:
      "Our kitchen brings people together through thoughtful food and a warm welcome. Come for a quiet catch-up, a special occasion or simply something good to eat.",
    offers: [
      {
        title: "The kitchen",
        description: "Explore a menu built around the way we love to eat.",
      },
      {
        title: "Gatherings",
        description: "Make room for a shared meal and a special occasion.",
      },
      {
        title: "Private dining",
        description: "Talk to us about bringing your people together.",
      },
    ],
    steps: ["Explore the menu", "Plan your visit", "Ask about a gathering"],
    order: ["gallery", "about", "offerings", "feature", "faq"],
  },
  {
    id: "hotel",
    name: "Boutique Hotel",
    category: "Food & Hospitality",
    brand: "The Palm House",
    layout: "hospitality",
    accent: "#4e6b61",
    paper: "#f7f4e9",
    ink: "#293c35",
    photo: 258154,
    eyebrow: "Somewhere to slow down.",
    headline: "Stay a little longer.",
    intro: "Thoughtful spaces, an easy welcome and a place to make your own.",
    aboutTitle: "A more personal stay.",
    aboutText:
      "Discover a place to pause, settle in and enjoy the details. Explore our spaces and get in touch to plan the stay that suits you.",
    offers: [
      {
        title: "Rooms & suites",
        description: "Find a space for your kind of stay.",
      },
      {
        title: "Dining & downtime",
        description: "Make time for unhurried meals and relaxed moments.",
      },
      {
        title: "Gatherings & stays",
        description: "Ask about group visits and special occasions.",
      },
    ],
    steps: [
      "Explore our spaces",
      "Share your travel plans",
      "Enquire about your stay",
    ],
    order: ["offerings", "about", "gallery", "feature", "faq"],
  },
  {
    id: "fashion",
    name: "Fashion & Clothing",
    category: "Retail & Lifestyle",
    brand: "Forma Studio",
    layout: "catalogue",
    accent: "#3d4135",
    paper: "#f0f0e9",
    ink: "#242921",
    photo: 994517,
    eyebrow: "Considered pieces. Everyday expression.",
    headline: "Wear your own story.",
    intro:
      "Explore a wardrobe with room for personality, texture and a fresh point of view.",
    aboutTitle: "Style in the details.",
    aboutText:
      "From the shape of a piece to the way it fits into your day, we believe personal style is built through thoughtful choices. Explore the collection and ask us about a piece you love.",
    offers: [
      {
        title: "The collection",
        description: "Discover the pieces and ideas in our current edit.",
      },
      {
        title: "Personal styling",
        description: "Find a look that fits your day and your point of view.",
      },
      {
        title: "Custom enquiries",
        description: "Discuss a particular fit, piece or occasion.",
      },
    ],
    steps: ["Explore the edit", "Find your favourites", "Ask about a piece"],
    order: ["about", "offerings", "feature", "gallery", "faq"],
  },
  {
    id: "retail",
    name: "Retail & Online Store",
    category: "Retail & Lifestyle",
    brand: "Everyday Objects",
    layout: "catalogue",
    accent: "#ae5b34",
    paper: "#f9f4ec",
    ink: "#352d26",
    photo: 264636,
    eyebrow: "Objects for a life well lived.",
    headline: "The everyday, reimagined.",
    intro:
      "Discover useful, thoughtful things for the spaces and routines you love.",
    aboutTitle: "Good things, thoughtfully chosen.",
    aboutText:
      "We bring together pieces with a purpose and a point of view. Browse the edit, find something that feels right and get in touch for more information.",
    offers: [
      {
        title: "For the home",
        description: "Considered pieces for the spaces you spend time in.",
      },
      {
        title: "Everyday essentials",
        description: "Useful favourites that fit naturally into your day.",
      },
      {
        title: "Gifting & enquiries",
        description:
          "Find something thoughtful or ask about a particular item.",
      },
    ],
    steps: [
      "Browse the collection",
      "Choose something useful",
      "Ask us for details",
    ],
    order: ["gallery", "about", "offerings", "feature", "faq"],
  },
  {
    id: "auto-service",
    name: "Auto Repairs & Service",
    category: "Property & Services",
    brand: "Motorworks",
    layout: "industrial",
    accent: "#d84e2d",
    paper: "#f0f1ed",
    ink: "#252c30",
    photo: 3807277,
    eyebrow: "Keep moving with confidence.",
    headline: "Care for the road ahead.",
    intro:
      "Straightforward conversations about your vehicle and the work it needs.",
    aboutTitle: "A practical workshop partner.",
    aboutText:
      "Tell us what you have noticed and what you need from your vehicle. We will discuss the next steps and the work involved before you decide how to proceed.",
    offers: [
      {
        title: "Service enquiries",
        description: "Talk through routine care and your vehicle concerns.",
      },
      {
        title: "Inspection & diagnostics",
        description: "Arrange an assessment and understand the findings.",
      },
      {
        title: "Repair planning",
        description: "Discuss the proposed work and agree the next step.",
      },
    ],
    steps: ["Describe the concern", "Arrange an assessment", "Agree the work"],
    order: ["offerings", "about", "gallery", "feature", "faq"],
  },
  {
    id: "clinic",
    name: "Medical & Dental Clinic",
    category: "Health & Care",
    brand: "Cedar Health",
    layout: "minimal",
    accent: "#286c76",
    paper: "#f4f8f6",
    ink: "#193d43",
    photo: 4386466,
    eyebrow: "A more personal conversation about care.",
    headline: "Start with being heard.",
    intro:
      "A welcoming space to discuss your health questions and arrange a visit.",
    aboutTitle: "Care built around a conversation.",
    aboutText:
      "Clear information and a thoughtful approach can make a difference. Get to know our practice, explore the services and ask us about an appointment.",
    offers: [
      {
        title: "Consultations",
        description: "Arrange time to discuss your concerns with the practice.",
      },
      {
        title: "Practice services",
        description: "Learn about available services and suitability.",
      },
      {
        title: "Visit information",
        description: "Find the details you need before coming in.",
      },
    ],
    steps: [
      "Read the practice information",
      "Ask about a consultation",
      "Prepare for your visit",
    ],
    order: ["about", "offerings", "feature", "gallery", "faq"],
  },
  {
    id: "fitness",
    name: "Fitness & Wellness Studio",
    category: "Beauty & Wellness",
    brand: "Movement Club",
    layout: "portrait",
    accent: "#475d32",
    paper: "#f6f3e9",
    ink: "#263024",
    photo: 1954524,
    eyebrow: "Find your way to move.",
    headline: "A little stronger. A little more you.",
    intro: "Discover movement, a routine and a community that fit your life.",
    aboutTitle: "Progress at your own pace.",
    aboutText:
      "There is no single way to get started. Explore our approach, talk about what you enjoy and find a session that works for you.",
    offers: [
      {
        title: "Studio sessions",
        description: "Make time for guided movement and a regular routine.",
      },
      {
        title: "Personal sessions",
        description: "Discuss a more individual approach to your goals.",
      },
      {
        title: "Community & events",
        description: "Connect with people through shared movement.",
      },
    ],
    steps: [
      "Explore the studio",
      "Find a starting point",
      "Plan your first session",
    ],
    order: ["gallery", "about", "offerings", "feature", "faq"],
  },
  {
    id: "photography",
    name: "Photography & Film",
    category: "Music & Creative",
    brand: "Studio Frame",
    layout: "studio",
    accent: "#a56547",
    paper: "#f7f3ed",
    ink: "#322a25",
    photo: 3379934,
    eyebrow: "Stories worth keeping.",
    headline: "See it differently.",
    intro:
      "Photography and film for the people, places and ideas that deserve a closer look.",
    aboutTitle: "An eye for the in-between.",
    aboutText:
      "Every project begins with a story. We take time to understand what you want to capture and shape a thoughtful visual response.",
    offers: [
      {
        title: "Portraits & people",
        description: "A considered approach to capturing personality.",
      },
      {
        title: "Brand stories",
        description: "Create visual work around the ideas behind a brand.",
      },
      {
        title: "Film & projects",
        description:
          "Explore a story through movement and a wider perspective.",
      },
    ],
    steps: [
      "Explore the portfolio",
      "Share your project",
      "Plan the creative approach",
    ],
    order: ["offerings", "about", "gallery", "feature", "faq"],
  },
  {
    id: "events",
    name: "Events & Weddings",
    category: "Food & Hospitality",
    brand: "Gather & Grace",
    layout: "wellness",
    accent: "#a16566",
    paper: "#fbf1ec",
    ink: "#493236",
    photo: 169190,
    eyebrow: "Bring your people together.",
    headline: "A day to remember.",
    intro:
      "Thoughtful planning and creative details for the moments you want to share.",
    aboutTitle: "Considered from the first idea.",
    aboutText:
      "Every gathering has its own character. Tell us about yours and we will help you think through the shape, atmosphere and details of the occasion.",
    offers: [
      {
        title: "Weddings",
        description: "Shape a celebration that feels personal to you.",
      },
      {
        title: "Private events",
        description: "Bring people together around an important moment.",
      },
      {
        title: "Creative planning",
        description: "Explore the setting, details and flow of your event.",
      },
    ],
    steps: [
      "Share your ideas",
      "Explore the possibilities",
      "Start the planning conversation",
    ],
    order: ["about", "offerings", "feature", "gallery", "faq"],
  },
  {
    id: "travel",
    name: "Travel & Tours",
    category: "Food & Hospitality",
    brand: "Elsewhere Travel",
    layout: "studio",
    accent: "#237e80",
    paper: "#f2f7f0",
    ink: "#204547",
    photo: 346885,
    eyebrow: "There is more to discover.",
    headline: "Go somewhere that stays with you.",
    intro:
      "Explore new places, consider your options and start planning your next journey.",
    aboutTitle: "A different point of view.",
    aboutText:
      "Travel begins with curiosity. We help you think through the places, pace and experiences that could make your next trip feel like yours.",
    offers: [
      {
        title: "Destinations",
        description: "Find inspiration for the places you want to explore.",
      },
      {
        title: "Travel planning",
        description: "Discuss the shape and practical details of your trip.",
      },
      {
        title: "Group journeys",
        description:
          "Ask about bringing people together for a shared experience.",
      },
    ],
    steps: [
      "Find your inspiration",
      "Share your travel plans",
      "Explore the next step",
    ],
    order: ["gallery", "about", "offerings", "feature", "faq"],
  },
  {
    id: "consultancy",
    name: "Consultancy & Business",
    category: "Legal & Professional",
    brand: "Northline Advisory",
    layout: "minimal",
    accent: "#31566d",
    paper: "#f3f6f6",
    ink: "#213947",
    photo: 3184465,
    eyebrow: "Perspective for what comes next.",
    headline: "Move forward with clarity.",
    intro:
      "Thoughtful conversations and practical direction for your next business decision.",
    aboutTitle: "An outside perspective. A practical approach.",
    aboutText:
      "We help teams step back, understand the challenge and decide where to focus. Tell us what is changing and what you want to work towards.",
    offers: [
      {
        title: "Business strategy",
        description: "Clarify priorities and explore possible directions.",
      },
      {
        title: "Team & operations",
        description: "Understand the way work happens and where to improve it.",
      },
      {
        title: "Project advisory",
        description: "Bring a focused perspective to a particular challenge.",
      },
    ],
    steps: [
      "Understand the challenge",
      "Explore the possibilities",
      "Agree a practical next step",
    ],
    order: ["offerings", "about", "gallery", "feature", "faq"],
  },
  {
    id: "nonprofit",
    name: "Nonprofit & Foundation",
    category: "Faith & Community",
    brand: "Common Ground",
    layout: "community",
    accent: "#c17432",
    paper: "#fbf5e9",
    ink: "#3b392b",
    photo: 6646918,
    eyebrow: "Good begins with people.",
    headline: "Together, there is possibility.",
    intro:
      "A community-led space for ideas, action and a shared sense of purpose.",
    aboutTitle: "People at the heart of the work.",
    aboutText:
      "We believe meaningful change starts with listening and working together. Learn about our focus, explore the work and find a way to get involved.",
    offers: [
      {
        title: "Our focus",
        description: "Discover the causes and conversations behind our work.",
      },
      {
        title: "Community projects",
        description: "Explore the activities that bring people together.",
      },
      {
        title: "Get involved",
        description:
          "Ask about volunteering, partnerships and ways to contribute.",
      },
    ],
    steps: [
      "Learn about the focus",
      "Explore the work",
      "Start a conversation",
    ],
    order: ["about", "offerings", "feature", "gallery", "faq"],
  },
];
const baseWebsiteTemplates: WebsiteTemplate[] = seeds.map((s) => ({
  id: s.id,
  name: s.name,
  category: s.category,
  layout: s.layout as TemplateLayout,
  sectionOrder: s.order,
  document: {
    version: 1,
    brandName: s.brand,
    eyebrow: s.eyebrow,
    headline: s.headline,
    intro: s.intro,
    ctaLabel:
      s.id === "church"
        ? "Plan your visit"
        : s.id === "school"
          ? "Explore the academy"
          : s.id === "music-label"
            ? "Explore the sound"
            : "Explore what we do",
    accent: s.accent,
    paper: s.paper,
    ink: s.ink,
    heroImage: `/template-art/${s.id}.svg`,
    aboutTitle: s.aboutTitle,
    aboutText: s.aboutText,
    offeringsTitle:
      s.id === "school"
        ? "Room to learn and grow"
        : s.id === "music-label"
          ? "The work behind the sound"
          : "Explore what we do",
    offerings: s.offers,
    galleryTitle:
      s.id === "photography" ? "A closer look" : "A little inspiration",
    gallery: [0, 1, 2].map((_, i) => ({
      src: `/template-art/${s.id}.svg`,
      alt: `${s.name} — original sample artwork ${i + 1}`,
    })),
    featureTitle:
      s.id === "church"
        ? "Your first visit starts here."
        : s.id === "school"
          ? "Your next chapter starts here."
          : "A thoughtful next step.",
    featureText:
      "Good things begin with a conversation. Get to know our approach and find the next step that feels right for you.",
    featureItems: s.steps,
    faqTitle: "A few things to know",
    faqs: [
      {
        question:
          s.id === "school"
            ? "How can we find out about admissions?"
            : s.id === "church"
              ? "Can I visit for the first time?"
              : "How do I get started?",
        answer:
          "Use the contact details below to tell us what you have in mind. We will discuss the information you need and the available next steps.",
      },
      {
        question: "Can I ask a question before deciding?",
        answer:
          "Of course. Get in touch with your questions and let us know the best way to reach you.",
      },
    ],
    contactTitle:
      s.id === "music-label"
        ? "Let’s make something worth hearing."
        : s.id === "church"
          ? "Come as you are."
          : "Let’s talk about what comes next.",
    contactText:
      "Tell us a little about what you have in mind. We would love to hear from you.",
  },
}));
const editions: {
  id: string;
  name: string;
  layout?: TemplateLayout;
  kind: "website" | "landing";
  accent?: string;
  paper?: string;
  ink?: string;
}[] = [
  { id: "signature", name: "Signature", kind: "website" },
  {
    id: "editorial",
    name: "Editorial",
    layout: "editorial",
    kind: "website",
    accent: "#8a613d",
    paper: "#f9f3e8",
    ink: "#29291f",
  },
  {
    id: "afterdark",
    name: "After Dark",
    layout: "stage",
    kind: "website",
    accent: "#d9ff76",
    paper: "#12191c",
    ink: "#f7f3e9",
  },
  {
    id: "minimal",
    name: "Minimal",
    layout: "minimal",
    kind: "website",
    accent: "#256963",
    paper: "#f2f8f6",
    ink: "#173c36",
  },
  {
    id: "portfolio",
    name: "Portfolio",
    layout: "studio",
    kind: "website",
    accent: "#ae5738",
    paper: "#fbf3ec",
    ink: "#402b23",
  },
  {
    id: "community",
    name: "Community",
    layout: "community",
    kind: "website",
    accent: "#675388",
    paper: "#f8f3fc",
    ink: "#342443",
  },
  {
    id: "showcase",
    name: "Showcase",
    layout: "catalogue",
    kind: "website",
    accent: "#38618c",
    paper: "#f1f5fa",
    ink: "#1c3047",
  },
  {
    id: "campaign",
    name: "Campaign",
    layout: "portrait",
    kind: "landing",
    accent: "#a64731",
    paper: "#fff4e8",
    ink: "#40291e",
  },
  {
    id: "launch",
    name: "Launch",
    layout: "minimal",
    kind: "landing",
    accent: "#225b99",
    paper: "#f3f7ff",
    ink: "#182e4d",
  },
  {
    id: "bold",
    name: "Bold",
    layout: "stage",
    kind: "landing",
    accent: "#f2b85d",
    paper: "#191719",
    ink: "#fbf4e9",
  },
];
export const websiteTemplates: WebsiteTemplate[] = baseWebsiteTemplates.flatMap(
  (base) =>
    editions.map((edition, i) => {
      const doc = JSON.parse(JSON.stringify(base.document)) as WebsiteDocument;
      doc.logoUrl = "";
      doc.serviceAreas = [];
      doc.socials = [];
      doc.reviews = [];
      doc.seoTitle = `${doc.brandName} | ${base.name}`;
      doc.seoDescription = doc.intro;
      if (edition.accent) {
        doc.accent = edition.accent;
        doc.paper = edition.paper!;
        doc.ink = edition.ink!;
      }
      if (edition.kind === "landing") {
        doc.eyebrow = `${base.name} · Let’s get started`;
        doc.ctaLabel = "Get in touch";
        doc.intro = `${base.document.intro} Tell us what you need and take the next step.`;
      }
      return {
        ...base,
        id: i === 0 ? base.id : `${base.id}-${edition.id}`,
        name: i === 0 ? base.name : `${base.name} — ${edition.name}`,
        sourceId: base.id,
        edition: edition.name,
        kind: edition.kind,
        layout: edition.layout || base.layout,
        sectionOrder:
          edition.kind === "landing"
            ? ["offerings", "about", "feature", "reviews", "areas", "faq"]
            : [
                ...base.sectionOrder.slice(0, 3),
                "areas",
                "reviews",
                ...base.sectionOrder.slice(3),
              ],
        document: doc,
      };
    }),
);
// Versioned defaults only affect new drafts. Saved v1 salon documents retain
// their original renderer until an owner explicitly chooses the new design.
const salon = websiteTemplates.find((t) => t.id === "hair-salon")!;
Object.assign(salon.document, {
  eyebrow: "THE ART OF FEELING YOURSELF",
  headline: "Good hair.\nA little more you.",
  intro:
    "Considered cuts, expressive colour and care for every texture. A slower, more personal kind of salon experience.",
  ctaLabel: "Request an appointment",
  accent: "#875844",
  paper: "#f7f3ec",
  ink: "#302521",
  seoTitle: "Hair, with a personal touch | Atelier Hair",
  seoDescription:
    "Considered cuts, expressive colour and care for every texture. Discover the studio, explore our services and request your next salon visit.",
  heroImage: "/template-photos/beauty/hero.jpg",
  aboutTitle: "A space to feel\nlike yourself.",
  aboutText:
    "Hair is personal. So is our approach. We begin with a conversation about your routine, your texture and the way you want to feel. Then we take the time to create something that belongs to you.\n\nFrom an everyday shape to a once-in-a-lifetime look, our studio brings thoughtful craft and a warm welcome to every chair.",
  offeringsTitle: "Your hair, thoughtfully considered.",
  offerings: [
    {
      slug: "cut-and-finish",
      category: "Cut & style",
      title: "Signature cut & finish",
      description:
        "A personal consultation, a precision shape and a finish that feels effortless. Designed around your texture, your proportions and your everyday routine.",
      duration: "60–90 minutes",
      price: "From ₦25,000",
      image: "/template-photos/beauty/styling.jpg",
      benefits: [
        "A shape designed for your texture",
        "Styling guidance for your routine",
        "A finish you can make your own",
      ],
      preparation:
        "Bring a few reference photos and tell us about your current hair routine.",
    },
    {
      slug: "colour-and-gloss",
      category: "Colour",
      title: "Colour & gloss",
      description:
        "Soft dimension, a fresh tone or a more expressive change. We talk through the possibilities and choose an approach with the condition of your hair in mind.",
      duration: "2–3 hours",
      price: "From ₦45,000",
      image: "/template-photos/beauty/colour.jpg",
      benefits: [
        "A considered colour consultation",
        "A personalised tone and finish",
        "Advice for maintaining your colour",
      ],
      preparation:
        "A consultation and sensitivity test may be required before colour appointments.",
    },
    {
      slug: "texture-and-care",
      category: "Care",
      title: "Texture & restorative care",
      description:
        "A dedicated moment for your hair and scalp. A consultation-led treatment with gentle styling and practical guidance for looking after your natural texture.",
      duration: "60 minutes",
      price: "From ₦20,000",
      image: "/template-photos/beauty/hero.jpg",
      benefits: [
        "Time to understand your hair",
        "A care-led treatment approach",
        "A simple home-care conversation",
      ],
      preparation:
        "Let us know about sensitivities, recent treatments or concerns when requesting your visit.",
    },
    {
      slug: "occasion-styling",
      category: "Occasion",
      title: "Occasion & bridal styling",
      description:
        "A thoughtful finishing touch for your celebration. From softly sculpted looks to a more polished statement, we design a style to complement you and the occasion.",
      duration: "90–120 minutes",
      price: "By consultation",
      image: "/template-photos/beauty/styling.jpg",
      benefits: [
        "A look planned around your occasion",
        "Space for inspiration and consultation",
        "A considered finishing detail",
      ],
      preparation:
        "Share your event date and inspiration. Bridal trials are arranged separately.",
    },
  ],
  galleryTitle: "A few moments from the chair.",
  gallery: [
    {
      src: "/template-photos/beauty/hero.jpg",
      alt: "Editorial portrait showing natural hair texture",
      category: "Texture",
    },
    {
      src: "/template-photos/beauty/styling.jpg",
      alt: "A stylist carefully finishing a salon client's hair",
      category: "Styling",
    },
    {
      src: "/template-photos/beauty/interior.jpg",
      alt: "Light-filled salon with thoughtfully arranged styling stations",
      category: "Studio",
    },
    {
      src: "/template-photos/beauty/colour.jpg",
      alt: "A salon colour and styling detail",
      category: "Colour",
    },
  ],
  featureTitle: "Thoughtful hands.\nA warm welcome.",
  featureText:
    "A team who listens first, works with intention and makes room for your individuality.",
  contactTitle: "Your next good hair day starts here.",
  contactText:
    "Tell us what you have in mind. We will help you choose the right service and arrange a time to visit.",
  reviews: [
    {
      name: "Demo client",
      quote: "Time to talk, thoughtful advice and a style that feels like me.",
      rating: 5,
    },
  ],
  beauty: {
    version: 2,
    demoContent: true,
    aboutImage: "/template-photos/beauty/interior.jpg",
    philosophy: [
      "Listen before we begin.",
      "Work with your natural texture.",
      "Make everyday care feel achievable.",
    ],
    stylists: [
      {
        name: "Ada",
        role: "Creative stylist",
        bio: "A thoughtful eye for shape, texture and the small details that make a look your own.",
        image: "/template-photos/beauty/stylist.jpg",
      },
      {
        name: "Maya",
        role: "Colour specialist",
        bio: "An intuitive approach to tone, dimension and a colour story that feels personal.",
        image: "/template-photos/beauty/colour.jpg",
      },
    ],
    hours: [
      { day: "Tuesday–Friday", hours: "9:00 AM–6:00 PM" },
      { day: "Saturday", hours: "9:00 AM–5:00 PM" },
      { day: "Sunday–Monday", hours: "By appointment" },
    ],
    contact: { phone: "", email: "", address: "", whatsapp: "", mapUrl: "" },
    pages: [
      {
        path: "",
        title: "Hair, with a personal touch",
        description:
          "Considered cuts, expressive colour and care for every texture. Discover the studio, explore our services and request your next salon visit.",
      },
      {
        path: "about",
        title: "Our story & stylists",
        description:
          "Get to know our salon philosophy, our creative stylists and the thoughtful details that make every visit a little more personal.",
      },
      {
        path: "services",
        title: "Services & treatments",
        description:
          "Explore precision cuts, colour and gloss, restorative hair care and occasion styling. Find the right service and request your appointment.",
      },
      {
        path: "gallery",
        title: "The salon gallery",
        description:
          "Discover our approach to texture, colour and styling through editorial imagery and a closer look at the salon experience.",
      },
      {
        path: "book",
        title: "Request an appointment",
        description:
          "Tell us about your hair and your preferred visit. Send an appointment request and our salon team will get in touch to confirm availability.",
      },
      {
        path: "contact",
        title: "Contact & opening hours",
        description:
          "Find our salon contact details, opening hours and location. Ask a question, explore our social channels or arrange your next visit.",
      },
    ],
  },
});

for (const [id, name, layout] of [
  ["blank-website", "Blank Website", "minimal"],
  ["blank-landing", "Blank Landing Page", "portrait"],
] as const) {
  const doc = JSON.parse(
    JSON.stringify(baseWebsiteTemplates[0].document),
  ) as WebsiteDocument;
  Object.assign(doc, {
    blank: true,
    brandName: "Your business",
    eyebrow: "",
    headline: "",
    intro: "",
    ctaLabel: "Get in touch",
    aboutTitle: "About",
    aboutText: "",
    offeringsTitle: "Services",
    offerings: [],
    galleryTitle: "Gallery",
    gallery: [],
    featureTitle: "Our approach",
    featureText: "",
    featureItems: [],
    faqTitle: "Questions",
    faqs: [],
    contactTitle: "Get in touch",
    contactText: "",
    heroImage: `/template-art/${id}.svg`,
    accent: "#245e50",
    paper: "#ffffff",
    ink: "#142c25",
    logoUrl: "",
    serviceAreas: [],
    socials: [],
    reviews: [],
    seoTitle: "",
    seoDescription: "",
  });
  websiteTemplates.push({
    id,
    name,
    category: "Blank starting points",
    layout,
    kind: "blank",
    sourceId: id,
    edition: "Blank",
    sectionOrder: [
      "about",
      "offerings",
      "gallery",
      "areas",
      "reviews",
      "feature",
      "faq",
    ],
    document: doc,
  });
}
// An additional original beauty-studio design. Existing IDs and saved drafts stay intact.
const skinDocument = JSON.parse(
  JSON.stringify(salon.document),
) as WebsiteDocument;
Object.assign(skinDocument, {
  brandName: "Rouge Bloom Studio",
  eyebrow: "BEAUTY, ON YOUR OWN TERMS",
  headline: "Where your\nindividuality blooms.",
  intro:
    "Personal skin rituals, expressive beauty and a little time just for you. Discover a studio that celebrates the way you are.",
  ctaLabel: "Book your session",
  accent: "#b52d28",
  paper: "#fffefa",
  ink: "#a92b26",
  heroImage: "/template-photos/beauty/skin-hero.jpg",
  seoTitle: "Personal beauty rituals | Rouge Bloom Studio",
  seoDescription:
    "Explore personal skin rituals, expressive beauty and considered nail care at Rouge Bloom Studio. Meet the artists and request your next appointment.",
  aboutTitle: "Your beauty. Your expression.",
  aboutText:
    "We believe beauty begins with listening. Your preferences, your routine and the way you want to feel guide every visit.\n\nOur independent studio brings a gentle approach and a creative eye to skin, makeup and nail care. We explain each step and make space for your questions.",
  offeringsTitle: "Our signature edit",
  offerings: [
    {
      slug: "skin-ritual",
      title: "The skin ritual",
      category: "Skin care",
      description:
        "A gentle cleanse, thoughtful hydration and time to reset. A personal ritual shaped around your skin and comfort.",
      duration: "60 minutes",
      price: "From ₦30,000",
      image: "/template-photos/beauty/skin-care.jpg",
      benefits: [
        "A personal consultation",
        "A gentle, considered routine",
        "Simple aftercare guidance",
      ],
      preparation:
        "Tell us about sensitivities and products you currently use. Suitability is discussed before treatment.",
    },
    {
      slug: "makeup-artistry",
      title: "Makeup, your way",
      category: "Makeup",
      description:
        "Soft definition or a bold point of view. An expressive look designed with you, for your moment.",
      duration: "75 minutes",
      price: "From ₦40,000",
      image: "/template-photos/beauty/skin-hero.jpg",
      benefits: [
        "A shared creative direction",
        "A personalised finish",
        "Time for the details",
      ],
      preparation: "Bring inspiration and let us know about any sensitivities.",
    },
    {
      slug: "nail-design",
      title: "The nail atelier",
      category: "Nail care",
      description:
        "Considered shaping, careful finishing and colour that feels like you. Small details, beautifully done.",
      duration: "60 minutes",
      price: "From ₦20,000",
      image: "/template-photos/beauty/colour.jpg",
      benefits: [
        "A shape you love",
        "Personal colour selection",
        "Care advice for home",
      ],
      preparation:
        "Tell us about existing products or extensions when requesting your visit.",
    },
  ],
  galleryTitle: "A closer look at our world",
  gallery: [
    {
      src: "/template-photos/beauty/skin-hero.jpg",
      alt: "A beauty portrait with thoughtful skin care",
      category: "Beauty",
    },
    {
      src: "/template-photos/beauty/skin-care.jpg",
      alt: "A relaxing studio skin care ritual",
      category: "Studio",
    },
    {
      src: "/template-photos/beauty/interior.jpg",
      alt: "An inviting beauty studio interior",
      category: "Studio",
    },
  ],
  featureTitle: "The artists behind the details",
  featureText:
    "A shared creative spirit. A thoughtful eye. A personal approach that makes every appointment feel like your own.",
  featureItems: ["Listen first", "Create together", "Care in every detail"],
  contactTitle: "Make a little space for yourself.",
  contactText:
    "Ask us about a service or request a studio visit. We will get in touch to discuss your preferences and confirm availability.",
  reviews: [
    {
      name: "Sample guest",
      quote:
        "A warm welcome, thoughtful details and a little time to feel like myself again.",
      rating: 5,
    },
  ],
});
skinDocument.beauty = {
  ...skinDocument.beauty!,
  design: "atelier",
  demoContent: true,
  aboutImage: "/template-photos/beauty/skin-care.jpg",
  philosophy: [
    "Listen with care",
    "Celebrate individuality",
    "Explain every step",
  ],
  stylists: [
    {
      name: "Ada Okoro",
      role: "Skin care artist",
      bio: "A calm, thoughtful approach to personal skin rituals.",
      image: "/template-photos/beauty/stylist.jpg",
    },
    {
      name: "Lola Bello",
      role: "Makeup artist",
      bio: "Colour, detail and a creative eye for individual expression.",
      image: "/template-photos/beauty/hero.jpg",
    },
    {
      name: "Zara Obi",
      role: "Nail artist",
      bio: "Careful finishing and a love of the smallest details.",
      image: "/template-photos/beauty/skin-artist.jpg",
    },
  ],
  pages: [
    {
      path: "",
      title: skinDocument.seoTitle!,
      description: skinDocument.seoDescription!,
    },
    {
      path: "about",
      title: "Our story | Rouge Bloom Studio",
      description: skinDocument.aboutText.split("\n\n")[0],
    },
    {
      path: "services",
      title: "Our services | Rouge Bloom Studio",
      description: skinDocument.intro,
    },
    ...skinDocument.offerings.map((service) => ({
      path: `services/${service.slug}`,
      title: `${service.title} | Rouge Bloom Studio`,
      description: service.description,
    })),
    {
      path: "gallery",
      title: "Studio gallery | Rouge Bloom Studio",
      description: skinDocument.intro,
    },
    {
      path: "book",
      title: "Request a visit | Rouge Bloom Studio",
      description: skinDocument.contactText,
    },
    {
      path: "contact",
      title: "Contact | Rouge Bloom Studio",
      description: skinDocument.contactText,
    },
  ],
};
websiteTemplates.push({
  id: "beauty-atelier",
  name: "Beauty Studio — Rouge Bloom",
  category: "Beauty & Wellness",
  layout: "portrait",
  kind: "website",
  sourceId: "beauty-atelier",
  edition: "Atelier",
  sectionOrder: [
    "offerings",
    "reviews",
    "about",
    "gallery",
    "feature",
    "areas",
    "faq",
  ],
  document: skinDocument,
});

// Another independent starter: warm cream, burgundy and a full-bleed salon portrait.
const luxeDocument = JSON.parse(
  JSON.stringify(salon.document),
) as WebsiteDocument;
Object.assign(luxeDocument, {
  brandName: "Velour Hair Studio",
  eyebrow: "A PERSONAL EXPRESSION OF STYLE",
  headline: "The art of\nbeautifully you.",
  intro:
    "Thoughtful cuts, luminous colour and care that celebrates your texture. Discover a more personal kind of salon experience.",
  ctaLabel: "Request your session",
  accent: "#50271f",
  paper: "#faf2eb",
  ink: "#30251f",
  heroImage: "/template-photos/beauty/luxe-hero.jpg",
  seoTitle: "Thoughtful cuts & luminous colour | Velour Hair Studio",
  seoDescription:
    "Explore thoughtful cuts, luminous colour and personal hair care at Velour Hair Studio. Meet the artists, discover our services and request your next visit.",
  aboutTitle: "An eye for detail. A feeling of belonging.",
  aboutText:
    "We see a salon visit as a conversation. About your routine, your hair and the way you want to show up in the world. Every appointment begins with listening.\n\nOur independent studio combines thoughtful technique with an easy welcome. From a small refresh to a new direction, we take time to find the look that feels like you.",
  offeringsTitle: "Our signature services",
  offerings: [
    {
      ...salon.document.offerings[0],
      slug: "signature-cut",
      title: "Signature cut & style",
    },
    {
      ...salon.document.offerings[1],
      slug: "colour-and-light",
      title: "Colour & light",
    },
    {
      ...salon.document.offerings[2],
      slug: "texture-ritual",
      title: "The texture ritual",
    },
    {
      ...salon.document.offerings[3],
      slug: "occasion-styling",
      title: "Occasion styling",
    },
  ],
  galleryTitle: "The studio edit",
  featureTitle: "Meet our artists",
  featureText:
    "A shared love of craft. An eye for the details that make a look your own.",
  contactTitle: "Ready for your next chapter?",
  contactText:
    "Your next look starts with a conversation. Tell us what you have in mind and we will be in touch to confirm availability and the right service for you.",
  reviews: [
    {
      name: "Sample guest · Ada",
      quote:
        "They took the time to listen. I left with a shape that feels completely like me.",
      rating: 5,
    },
    {
      name: "Sample guest · Tolu",
      quote:
        "A warm welcome and thoughtful care, from the first conversation to the finishing touches.",
      rating: 5,
    },
  ],
});
luxeDocument.beauty = {
  ...luxeDocument.beauty!,
  design: "luxe",
  demoContent: true,
  stylists: [
    {
      name: "Amara Eze",
      role: "Cut & styling artist",
      bio: "Personal shapes and considered finishes for everyday confidence.",
      image: "/template-photos/beauty/stylist.jpg",
    },
    {
      name: "Tomi James",
      role: "Colour artist",
      bio: "Soft dimension, thoughtful colour and a creative eye for the individual.",
      image: "/template-photos/beauty/skin-artist.jpg",
    },
    {
      name: "Zuri Cole",
      role: "Texture specialist",
      bio: "A gentle approach to texture, care and expressive styling.",
      image: "/template-photos/beauty/luxe-hero.jpg",
    },
  ],
  pages: [
    {
      path: "",
      title: luxeDocument.seoTitle!,
      description: luxeDocument.seoDescription!,
    },
    {
      path: "about",
      title: "Our story | Velour Hair Studio",
      description: luxeDocument.aboutText.split("\n\n")[0],
    },
    {
      path: "services",
      title: "Our services | Velour Hair Studio",
      description: luxeDocument.intro,
    },
    ...luxeDocument.offerings.map((service) => ({
      path: `services/${service.slug}`,
      title: `${service.title} | Velour Hair Studio`,
      description: service.description,
    })),
    {
      path: "gallery",
      title: "Studio gallery | Velour Hair Studio",
      description: luxeDocument.intro,
    },
    {
      path: "book",
      title: "Request your session | Velour Hair Studio",
      description: luxeDocument.contactText,
    },
    {
      path: "contact",
      title: "Contact | Velour Hair Studio",
      description: luxeDocument.contactText,
    },
  ],
};
websiteTemplates.push({
  id: "salon-luxe",
  name: "Hair Salon — Velour",
  category: "Beauty & Wellness",
  layout: "portrait",
  kind: "website",
  sourceId: "salon-luxe",
  edition: "Luxe",
  sectionOrder: [
    "offerings",
    "about",
    "reviews",
    "gallery",
    "areas",
    "feature",
    "faq",
  ],
  document: luxeDocument,
});

// Crown & Blade is a separate monochrome barbershop starter, not a replacement.
const barberDocument = JSON.parse(
  JSON.stringify(salon.document),
) as WebsiteDocument;
Object.assign(barberDocument, {
  brandName: "Crown & Blade",
  eyebrow: "SHARP CRAFT. INDIVIDUAL STYLE.",
  headline: "Your cut.\nYour character.",
  intro:
    "Precision cuts, considered beard care and a chair where you can be yourself. A modern barbershop built around good craft and an easy welcome.",
  ctaLabel: "Request your appointment",
  accent: "#f7f7f2",
  paper: "#111111",
  ink: "#f7f7f2",
  heroImage: "/template-photos/beauty/barber-studio.jpg",
  seoTitle: "Precision cuts & beard care | Crown & Blade",
  seoDescription:
    "Discover precision cuts, traditional shaves and considered beard care at Crown & Blade. Explore our work, meet the barbers and request your next appointment.",
  aboutTitle: "Respect the craft. Make it your own.",
  aboutText:
    "A good cut starts with a conversation. We listen to your routine, your texture and the way you want to wear your hair, then bring a careful eye to every line and finish.\n\nOur independent barbershop blends time-honoured care with a modern point of view. An easy welcome, an honest conversation and a look that feels like you.",
  offeringsTitle: "Our signature services",
  offerings: [
    {
      slug: "signature-cut",
      title: "Signature haircut",
      category: "Cuts",
      description:
        "A personal consultation, a considered shape and a careful finish. Designed around your texture and everyday routine.",
      duration: "45–60 minutes",
      price: "From ₦15,000",
      image: "/template-photos/beauty/barber-studio.jpg",
      benefits: [
        "A personal consultation",
        "A shape that suits your routine",
        "Simple styling advice",
      ],
      preparation:
        "Bring a reference or tell us what you would like to change.",
    },
    {
      slug: "traditional-shave",
      title: "Traditional shave",
      category: "Shaves",
      description:
        "A slower grooming ritual with warm towels and careful finishing. We discuss your skin and preferences before we begin.",
      duration: "40 minutes",
      price: "From ₦10,000",
      image: "/template-photos/beauty/barber-craft.jpg",
      benefits: [
        "A considered consultation",
        "Warm-towel preparation",
        "A comfortable finish",
      ],
      preparation:
        "Tell your barber about sensitivities, irritation or recent skin treatments.",
    },
    {
      slug: "beard-sculpt",
      title: "Beard sculpting",
      category: "Beard care",
      description:
        "Balance, shape and definition. A tidy-up or a new direction, finished with guidance for care at home.",
      duration: "30 minutes",
      price: "From ₦8,000",
      image: "/template-photos/beauty/barber-cut.jpg",
      benefits: [
        "Personal shape and definition",
        "A careful finish",
        "Home-care advice",
      ],
      preparation:
        "Come with your beard as you normally wear it and share the look you have in mind.",
    },
  ],
  galleryTitle: "The art of the craft",
  gallery: [
    {
      src: "/template-photos/beauty/barber-studio.jpg",
      alt: "A barber carefully shaping a client's haircut",
      category: "Cuts",
    },
    {
      src: "/template-photos/beauty/barber-craft.jpg",
      alt: "A traditional barbering ritual in progress",
      category: "Care",
    },
    {
      src: "/template-photos/beauty/barber-cut.jpg",
      alt: "Tools of the barbering craft",
      category: "Studio",
    },
  ],
  featureTitle: "Meet the barbers",
  featureText: "Different perspectives. A shared respect for the details.",
  featureItems: [
    "Precision cuts",
    "Thoughtful beard care",
    "Every texture welcome",
  ],
  contactTitle: "Your next look starts here.",
  contactText:
    "Tell us what you have in mind and when you would like to visit. We will be in touch to confirm your service, timing and final price.",
  reviews: [
    {
      name: "Sample guest · Chidi",
      quote: "Good conversation, careful work and a cut that feels like me.",
      rating: 5,
    },
    {
      name: "Sample guest · Wale",
      quote: "They listened to what I wanted and took care of the details.",
      rating: 5,
    },
    {
      name: "Sample guest · Emeka",
      quote:
        "An easy welcome and a thoughtful finish. A little time well spent.",
      rating: 5,
    },
  ],
});
barberDocument.beauty = {
  ...barberDocument.beauty!,
  design: "barber",
  demoContent: true,
  aboutImage: "/template-photos/beauty/barber-craft.jpg",
  philosophy: [
    "Listen before the first cut",
    "Respect every texture",
    "Take care of the details",
  ],
  stylists: [
    {
      name: "Tunde Cole",
      role: "Cut & shave specialist",
      bio: "Considered shapes, careful lines and an easy conversation.",
      image: "/template-photos/beauty/barber-artist-one.jpg",
    },
    {
      name: "Dayo Obi",
      role: "Texture & styling artist",
      bio: "A personal approach to texture, shape and everyday style.",
      image: "/template-photos/beauty/barber-artist-two.jpg",
    },
    {
      name: "Kene James",
      role: "Beard care specialist",
      bio: "Thoughtful grooming and a sharp eye for balance and definition.",
      image: "/template-photos/beauty/barber-artist-three.jpg",
    },
  ],
  pages: [
    {
      path: "",
      title: barberDocument.seoTitle!,
      description: barberDocument.seoDescription!,
    },
    {
      path: "about",
      title: "Our story | Crown & Blade",
      description: barberDocument.aboutText.split("\n\n")[0],
    },
    {
      path: "services",
      title: "Our services | Crown & Blade",
      description: barberDocument.intro,
    },
    ...barberDocument.offerings.map((service) => ({
      path: `services/${service.slug}`,
      title: `${service.title} | Crown & Blade`,
      description: service.description,
    })),
    {
      path: "gallery",
      title: "Our work | Crown & Blade",
      description: barberDocument.intro,
    },
    {
      path: "book",
      title: "Request a visit | Crown & Blade",
      description: barberDocument.contactText,
    },
    {
      path: "contact",
      title: "Contact | Crown & Blade",
      description: barberDocument.contactText,
    },
  ],
};
websiteTemplates.push({
  id: "barber-monochrome",
  name: "Barbershop — Crown & Blade",
  category: "Beauty & Wellness",
  layout: "portrait",
  kind: "website",
  sourceId: "barber-monochrome",
  edition: "Monochrome",
  sectionOrder: [
    "offerings",
    "gallery",
    "about",
    "reviews",
    "areas",
    "feature",
    "faq",
  ],
  document: barberDocument,
});

// Solace is an independent spa starter; prices, people and reviews are editable examples.
const spaDocument = JSON.parse(
  JSON.stringify(salon.document),
) as WebsiteDocument;
Object.assign(spaDocument, {
  brandName: "Solace Beauty & Spa",
  eyebrow: "A LITTLE TIME, JUST FOR YOU",
  headline: "Beauty, care\nand a softer pace.",
  intro:
    "Personal beauty rituals, gentle care and room to pause. Discover a welcoming studio that helps you feel a little more like yourself.",
  ctaLabel: "Request an appointment",
  accent: "#c9593e",
  paper: "#fffaf6",
  ink: "#342d29",
  heroImage: "/template-photos/beauty/spa-hero.jpg",
  seoTitle: "Beauty, care & a softer pace | Solace Beauty & Spa",
  seoDescription:
    "Discover personal beauty rituals, relaxing spa visits and thoughtful packages at Solace Beauty & Spa. Meet the team and request your next appointment.",
  aboutTitle: "A calm space. A personal approach.",
  aboutText:
    "We make room for a slower kind of appointment. One that begins with a conversation about your preferences, your routine and what would help you feel comfortable.\n\nFrom a simple refresh to time set aside for yourself, our independent studio brings a thoughtful touch to every visit. We explain what to expect and make space for your questions.",
  offeringsTitle: "Our beauty & spa services",
  offerings: [
    ...[
      [
        "relaxation-massage",
        "Relaxation massage",
        "A gentle, unhurried session shaped around your comfort and preferences.",
        "60 minutes",
        "From ₦25,000",
        "skin-care.jpg",
      ],
      [
        "facial-ritual",
        "Facial ritual",
        "A considered cleanse, hydration and simple care guidance for your routine.",
        "60 minutes",
        "From ₦30,000",
        "skin-hero.jpg",
      ],
      [
        "skin-care",
        "Skin care consultation",
        "A conversation about your routine and the care that feels right for you.",
        "30 minutes",
        "From ₦15,000",
        "spa-hero.jpg",
      ],
      [
        "nail-care",
        "Nail care",
        "Thoughtful shaping, careful finishing and colour that feels like you.",
        "45 minutes",
        "From ₦15,000",
        "colour.jpg",
      ],
      [
        "makeup",
        "Makeup artistry",
        "Soft definition or a creative statement, designed together for your moment.",
        "75 minutes",
        "From ₦35,000",
        "luxe-hero.jpg",
      ],
      [
        "quiet-time",
        "Quiet-time ritual",
        "A slower studio visit with a warm welcome and a personal care conversation.",
        "45 minutes",
        "From ₦20,000",
        "spa-interior.jpg",
      ],
      [
        "hand-foot-care",
        "Hand & foot care",
        "A careful refresh with gentle shaping, finishing and practical aftercare advice.",
        "60 minutes",
        "From ₦22,000",
        "skin-care.jpg",
      ],
      [
        "occasion-beauty",
        "Occasion beauty",
        "A personal consultation and a considered beauty look for your special occasion.",
        "90 minutes",
        "By consultation",
        "stylist.jpg",
      ],
    ].map(([slug, title, description, duration, price, image]) => ({
      slug,
      title,
      description,
      duration,
      price,
      image: `/template-photos/beauty/${image}`,
      category: "Treatment",
      benefits: [
        "A personal consultation",
        "Care shaped around your preferences",
        "Simple aftercare guidance",
      ],
      preparation:
        "Tell us about allergies, sensitivities, recent treatments and any concerns before your visit. Your team will discuss suitability, timing and final pricing with you.",
    })),
    ...[
      [
        "restore-package",
        "Restore",
        "From ₦40,000",
        ["Personal consultation", "Facial ritual", "Aftercare conversation"],
      ],
      [
        "renew-package",
        "Renew",
        "From ₦60,000",
        ["Personal consultation", "Relaxation massage", "Hand & foot care"],
      ],
      [
        "celebrate-package",
        "Celebrate",
        "From ₦75,000",
        ["Personal consultation", "Makeup artistry", "Nail care"],
      ],
    ].map(([slug, title, price, benefits]) => ({
      slug: slug as string,
      title: title as string,
      price: price as string,
      benefits: benefits as string[],
      category: "Package",
      description:
        "A considered combination of studio services, with timing and suitability discussed before your appointment.",
      duration: "By consultation",
      image: "/template-photos/beauty/spa-interior.jpg",
      preparation:
        "Your studio confirms availability, package inclusions and final pricing before the visit. This request does not take payment.",
    })),
  ],
  galleryTitle: "A little look inside",
  gallery: [
    {
      src: "/template-photos/beauty/skin-care.jpg",
      alt: "A gentle facial care ritual",
      category: "Care",
    },
    {
      src: "/template-photos/beauty/spa-interior.jpg",
      alt: "A calm and welcoming spa space",
      category: "Studio",
    },
    {
      src: "/template-photos/beauty/skin-hero.jpg",
      alt: "A personal facial treatment in progress",
      category: "Care",
    },
    {
      src: "/template-photos/beauty/spa-hero.jpg",
      alt: "A beauty portrait with a natural finish",
      category: "Beauty",
    },
  ],
  featureTitle: "Thoughtful people. A gentle touch.",
  featureText:
    "Different skills, a shared commitment to making you feel welcome.",
  featureItems: [
    "Personal consultation",
    "Comfort comes first",
    "Transparent conversations",
    "Care for your routine",
  ],
  faqTitle: "Notes on beauty & care",
  faqs: [
    {
      question: "Preparing for your first spa visit",
      answer:
        "Start with a conversation. Tell the studio what you would like from the visit, how much time you have and whether there is anything that would make you more comfortable. You can ask about the treatment, the products used and the final price before deciding.\n\nShare any allergies, sensitivities, recent procedures or health concerns before the appointment. A treatment may need to be adapted or postponed. If you are unsure about suitability, speak to a qualified health professional.\n\nArrive with time to settle in, wear something comfortable and bring your questions. Your visit should feel considered and personal, with no pressure to choose a service you do not want.",
    },
    {
      question: "A simpler everyday skin routine",
      answer:
        "A good routine can be simple. Introduce changes gradually and pay attention to how your skin feels. Gentle cleansing, suitable hydration and appropriate sun protection are useful topics to discuss with your skin-care professional.\n\nMore products do not automatically mean better care. Ask about ingredients, sensitivities and how a product fits with what you already use. Follow product instructions and stop using anything that causes irritation.\n\nThis is general information, not a diagnosis or personal treatment plan. Persistent irritation, new symptoms or concerns about a skin condition deserve advice from a qualified clinician.",
    },
    {
      question: "Making time for a slower appointment",
      answer:
        "Setting aside time for yourself does not need to be complicated. Choose a visit that fits your day and talk with the team about your preferences before it begins. Quiet time, a little conversation or extra explanation can all be part of a personal experience.\n\nYou can ask the practitioner to adjust pressure, pause a service or explain a step. Feeling comfortable includes knowing that you can change your mind.\n\nAfter your appointment, give yourself room to ease back into the day. Ask for any relevant aftercare guidance and choose a pace that feels right for you.",
    },
    {
      question: "Choosing a beauty package",
      answer:
        "A package can be a useful way to plan a few services together. Begin with what you actually want from the visit rather than the number of treatments listed. Ask which services are included, how long they take and how the final price is confirmed.\n\nTell the studio about sensitivities, preferences and any timing constraints. Some combinations may not suit every guest, and your team should discuss alternatives before you decide.\n\nA request is not a confirmed reservation or a payment. Ask about the studio's booking, cancellation and aftercare arrangements so you know what to expect.",
    },
  ],
  contactTitle: "Make a little space for yourself.",
  contactText:
    "Tell us what you have in mind. We will get in touch to discuss suitability, availability and the right service for you.",
  reviews: [
    {
      name: "Sample guest · Ada",
      quote:
        "A warm welcome and time to slow down. Every detail felt considered.",
      rating: 5,
    },
    {
      name: "Sample guest · Kemi",
      quote: "They listened to my preferences and explained each step clearly.",
      rating: 5,
    },
    {
      name: "Sample guest · Zainab",
      quote:
        "A calm space, thoughtful care and a lovely little pause in my week.",
      rating: 5,
    },
  ],
});
spaDocument.beauty = {
  ...spaDocument.beauty!,
  design: "spa",
  demoContent: true,
  aboutImage: "/template-photos/beauty/spa-interior.jpg",
  philosophy: [
    "Listen first",
    "Respect your comfort",
    "Explain each step",
    "Keep care personal",
  ],
  stylists: [
    {
      name: "Ada Eze",
      role: "Skin care artist",
      bio: "A gentle approach and time for your questions.",
      image: "/template-photos/beauty/spa-hero.jpg",
    },
    {
      name: "Lola James",
      role: "Makeup artist",
      bio: "Personal expression, colour and a considered finish.",
      image: "/template-photos/beauty/luxe-hero.jpg",
    },
    {
      name: "Zara Cole",
      role: "Beauty specialist",
      bio: "An eye for detail and a warm studio welcome.",
      image: "/template-photos/beauty/stylist.jpg",
    },
    {
      name: "Amara Obi",
      role: "Nail care artist",
      bio: "Careful finishing and simple care guidance.",
      image: "/template-photos/beauty/skin-artist.jpg",
    },
  ],
  pages: [
    {
      path: "",
      title: spaDocument.seoTitle!,
      description: spaDocument.seoDescription!,
    },
    ...[
      ["about", "Our story"],
      ["services", "Our services"],
      ["gallery", "Studio gallery"],
      ["book", "Request a visit"],
      ["contact", "Contact"],
    ].map(([path, title]) => ({
      path,
      title: `${title} | Solace Beauty & Spa`,
      description: spaDocument.intro,
    })),
    ...spaDocument.offerings.map((o) => ({
      path: `services/${o.slug}`,
      title: `${o.title} | Solace Beauty & Spa`,
      description: o.description,
    })),
  ],
};
websiteTemplates.push({
  id: "spa-solace",
  name: "Spa & Wellness — Solace",
  category: "Beauty & Wellness",
  layout: "portrait",
  kind: "website",
  sourceId: "spa-solace",
  edition: "Spa",
  sectionOrder: [
    "about",
    "offerings",
    "feature",
    "gallery",
    "reviews",
    "faq",
    "areas",
  ],
  document: spaDocument,
});

// Original editorial law-firm design, independent from the existing law-firm editions.
const legalDocument = JSON.parse(
  JSON.stringify(baseWebsiteTemplates[0].document),
) as WebsiteDocument;
Object.assign(legalDocument, {
  design: "legal",
  demoContent: true,
  aboutImage: "/template-photos/legal/team.jpg",
  brandName: "Alden & Rowe",
  eyebrow: "CONSIDERED COUNSEL. CLEARER DECISIONS.",
  headline: "ALDEN\n& ROWE",
  intro:
    "Practical legal guidance for the decisions that matter to you and your business.",
  ctaLabel: "Request a consultation",
  accent: "#cf6b45",
  paper: "#f8f7f0",
  ink: "#30332a",
  heroImage: "/template-photos/legal/office.jpg",
  logoUrl: "",
  seoTitle: "Considered counsel, clearer decisions | Alden & Rowe",
  seoDescription:
    "Explore Alden & Rowe's approach to business, employment, property and dispute matters. Meet the team and make a general consultation enquiry.",
  aboutTitle: "A considered approach to your next step.",
  aboutText:
    "Legal matters are personal, even when they concern a business. We begin by listening to your priorities, understanding the context and explaining what a useful next step could look like.\n\nOur approach combines clear communication with practical thinking. We discuss scope, timing and fees before agreeing an engagement, and keep you informed as the work develops.",
  offeringsTitle: "Practice areas",
  offerings: [
    {
      slug: "business-law",
      title: "Business law",
      description:
        "Support for commercial arrangements, contracts and the decisions that shape your business.",
      benefits: [
        "Understanding the commercial context",
        "Reviewing the available options",
        "Agreeing a practical scope of work",
      ],
      preparation:
        "Bring a brief outline of the matter. The firm will tell you which documents to share through an appropriate channel.",
    },
    {
      slug: "employment-workplace",
      title: "Employment & workplace",
      description:
        "A clear, considered approach to workplace arrangements, policies and employment matters.",
      benefits: [
        "Understanding the working relationship",
        "Explaining possible next steps",
        "A conversation about scope and timing",
      ],
      preparation:
        "Prepare a short summary of your concerns and any relevant dates. Avoid sending sensitive documents through the initial enquiry form.",
    },
    {
      slug: "property-real-estate",
      title: "Property & real estate",
      description:
        "Guidance for property decisions, agreements and transactions, shaped around your priorities.",
      benefits: [
        "Considering your priorities",
        "Identifying information needed for review",
        "Planning a clear next step",
      ],
      preparation:
        "The firm will discuss the information it needs and the appropriate way to provide it.",
    },
    {
      slug: "dispute-resolution",
      title: "Dispute resolution",
      description:
        "Practical thinking when a disagreement needs a structured conversation and a clear way forward.",
      benefits: [
        "Listening to the background",
        "Explaining available approaches",
        "Discussing timing and next steps",
      ],
      preparation:
        "Note key dates and the people involved. Time-sensitive matters should be raised directly with a qualified lawyer.",
    },
  ],
  galleryTitle: "Meet our attorneys",
  gallery: [
    {
      src: "/template-photos/legal/attorney-one.jpg",
      alt: "Ada Rowe",
      category: "Sample profile · Employment & workplace",
    },
    {
      src: "/template-photos/legal/attorney-two.jpg",
      alt: "Tunde Alden",
      category: "Sample profile · Business & property",
    },
    {
      src: "/template-photos/legal/attorney-three.jpg",
      alt: "Kene James",
      category: "Sample profile · Dispute resolution",
    },
  ],
  featureTitle: "Clear communication. Thoughtful work.",
  featureText:
    "Good counsel begins with listening, makes room for questions and helps you understand the decisions ahead.",
  featureItems: [
    "Listen carefully",
    "Explain the options",
    "Agree a clear next step",
  ],
  faqTitle: "News & perspectives",
  faqs: [
    {
      question: "Preparing for a first legal consultation",
      answer:
        "Begin with a short summary of what you would like help with and any dates that may matter. A first conversation is an opportunity to explain your priorities and ask how the firm approaches this type of work.\n\nAsk about scope, timing, fees and the steps needed before an engagement can begin. The firm may need to check for conflicts and gather more information before it can advise you.\n\nDo not send confidential documents through a general website form. Ask the firm which information it needs and the appropriate channel for sharing it. This article provides general information, not legal advice for a particular situation.",
    },
    {
      question: "Keeping business records organised",
      answer:
        "An organised record of agreements, decisions and key correspondence can make a professional consultation more focused. Keep documents in a consistent location, record relevant dates and separate signed versions from working drafts.\n\nAccess and retention arrangements should fit your business and any applicable requirements. Ask an appropriate professional about records you are required to keep, how long to keep them and who should have access.\n\nThis is general organisational guidance. It does not establish a legal retention policy or replace advice on your circumstances.",
    },
    {
      question: "Understanding the scope of an engagement",
      answer:
        "Before professional work begins, ask what is included, what information is needed and how the firm will communicate with you. Clear expectations help both sides understand the purpose of the engagement.\n\nDiscuss fees, timing, points of contact and how a change in scope would be handled. If something is unclear, ask for an explanation before you agree.\n\nThe terms of any engagement are determined by the agreement with your lawyer. Reading this article or sending a general enquiry does not create a lawyer-client relationship.",
    },
  ],
  contactTitle: "Let’s discuss your next step.",
  contactText:
    "Send a brief general enquiry. The firm will contact you to discuss suitability, scope, availability and fees before agreeing an engagement.",
  serviceAreas: [],
  socials: [],
  reviews: [],
});
websiteTemplates.push({
  id: "law-firm-counsel",
  name: "Law Firm — Alden & Rowe",
  category: "Legal & Professional",
  layout: "editorial",
  kind: "website",
  sourceId: "law-firm-counsel",
  edition: "Counsel",
  sectionOrder: [
    "about",
    "offerings",
    "gallery",
    "feature",
    "faq",
    "areas",
    "reviews",
  ],
  document: legalDocument,
});

// Family-law edition: original content inspired by the supplied layout reference.
const familyDocument = JSON.parse(
  JSON.stringify(legalDocument),
) as WebsiteDocument;
Object.assign(familyDocument, {
  legalVariant: "family",
  heroImage: "/template-photos/legal/family-hero.jpg",
  brandName: "Hartwell & Vale",
  eyebrow: "FAMILY LAW. A THOUGHTFUL WAY FORWARD.",
  headline: "Guidance for life's next chapter.",
  intro:
    "Compassionate counsel for your family, with clear advice at every step.",
  ctaLabel: "Request a consultation",
  accent: "#d4e9f3",
  paper: "#fbfced",
  ink: "#102140",
  seoTitle: "Family law, with care | Hartwell & Vale",
  seoDescription:
    "Discover a thoughtful approach to separation, parenting arrangements, family agreements and estate planning. Meet our sample team and explore a first consultation.",
  aboutTitle: "Compassion in counsel. Clarity in every decision.",
  aboutText:
    "Every family has its own story. We start by listening to yours, understanding your priorities and explaining the options in language that makes sense.\n\nFrom changing relationships to plans for the future, our approach gives you space to ask questions and consider your next step. Scope, availability and fees are agreed before any engagement begins.",
  offeringsTitle: "Support for what matters most",
  offerings: [
    {
      slug: "separation-divorce",
      title: "Separation & divorce",
      image: "/template-photos/legal/office.jpg",
      description:
        "Navigate a changing relationship with a clearer understanding of the process and your options.",
      benefits: [
        "Discuss your priorities",
        "Understand the process",
        "Plan practical next steps",
      ],
      preparation:
        "Prepare a brief outline of your situation and important dates. Ask the firm how to share documents securely.",
    },
    {
      slug: "parenting-arrangements",
      title: "Children & parenting",
      image: "/template-photos/legal/team.jpg",
      description:
        "Thoughtful guidance on parenting arrangements, with attention to your family's circumstances.",
      benefits: [
        "Understand the family's needs",
        "Explore available arrangements",
        "Discuss appropriate professional support",
      ],
      preparation:
        "Bring a short summary of your concerns. Avoid including sensitive information about children in the initial form.",
    },
    {
      slug: "family-agreements",
      title: "Family agreements",
      image: "/template-photos/legal/office.jpg",
      description:
        "Discuss agreements and financial arrangements with clear expectations about scope and advice.",
      benefits: [
        "Review your priorities",
        "Discuss information needed",
        "Understand the next step",
      ],
      preparation:
        "Ask which documents are relevant before sending financial or personal information.",
    },
    {
      slug: "wills-estate-planning",
      title: "Wills & future planning",
      image: "/template-photos/legal/team.jpg",
      description:
        "Consider the future with guidance on wills, responsibilities and your family's wishes.",
      benefits: [
        "Outline your wishes",
        "Identify questions for advice",
        "Discuss suitable planning",
      ],
      preparation:
        "Prepare your questions and a general outline of your goals. Specific advice depends on your circumstances and applicable law.",
    },
  ],
  galleryTitle: "People who listen. Counsel you can understand.",
  gallery: [
    {
      src: "/template-photos/legal/attorney-one.jpg",
      alt: "Amara Vale",
      category: "Sample profile · Family law",
    },
    {
      src: "/template-photos/legal/attorney-two.jpg",
      alt: "Daniel Hartwell",
      category: "Sample profile · Family agreements",
    },
    {
      src: "/template-photos/legal/attorney-three.jpg",
      alt: "Nneka Cole",
      category: "Sample profile · Future planning",
    },
  ],
  featureTitle: "A more considered conversation",
  featureText:
    "You deserve time to be heard, room to ask questions and clarity about what comes next.",
  featureItems: ["Listen with care", "Explain clearly", "Plan together"],
  faqTitle: "Before we begin",
  faqs: [
    {
      question: "What should I bring to a first conversation?",
      answer:
        "Start with a short outline of your concerns, your questions and any important dates. The firm will explain which documents are needed and how to share them securely.\n\nA first enquiry does not create a lawyer-client relationship. Scope, fees and suitability must be agreed separately.",
    },
    {
      question: "Can I send private family information through the form?",
      answer:
        "Please keep your initial enquiry general. Do not send sensitive case details, children's information or confidential documents through a public website form.\n\nAsk the firm about an appropriate channel before sharing private information.",
    },
    {
      question: "How are fees and next steps agreed?",
      answer:
        "Ask what work is included, how fees are calculated and who will keep you informed. The firm should discuss scope and availability before you decide to proceed.\n\nUrgent matters should be raised directly with a qualified lawyer. This website provides general information only.",
    },
  ],
  contactTitle: "Begin the conversation.",
  contactText:
    "Tell us how we can help, in general terms. We will discuss the appropriate next step before any engagement is agreed.",
});
websiteTemplates.push({
  id: "family-law",
  name: "Family Law — Hartwell & Vale",
  category: "Legal & Professional",
  layout: "editorial",
  kind: "website",
  sourceId: "family-law",
  edition: "Family",
  sectionOrder: [
    "about",
    "offerings",
    "gallery",
    "feature",
    "faq",
    "areas",
    "reviews",
  ],
  document: familyDocument,
});

// Catalogue demonstration photography only. Existing saved customer documents are
// never rewritten by this policy. Add future default photos to the reviewed source manifest.
const reviewedTemplatePhotos = {
  "business-woman": {
    src: "/template-photos/african/business-woman.jpg",
    alt: "African American woman walking down stairs holding smartphone and bag.",
  },
  "business-professional": {
    src: "/template-photos/african/business-professional.jpg",
    alt: "Professional African American woman in business attire standing confidently in an office environment.",
  },
  "business-elegance": {
    src: "/template-photos/african/business-elegance.jpg",
    alt: "Elegant woman in a red dress using a tablet indoors, exuding confidence.",
  },
  lawyer: {
    src: "/template-photos/african/lawyer.jpg",
    alt: "Elegant portrait of a female barrister in Abuja, showcasing professional legal attire.",
  },
  "lawyer-smile": {
    src: "/template-photos/african/lawyer-smile.jpg",
    alt: "Smiling female lawyer in traditional legal attire posing confidently indoors.",
  },
  "portrait-braids": {
    src: "/template-photos/african/portrait-braids.jpg",
    alt: "Striking portrait of a woman with braided hair in a natural setting.",
  },
  "portrait-fashion": {
    src: "/template-photos/african/portrait-fashion.jpg",
    alt: "Portrait of a woman in a beige dress standing confidently in nature under a blue sky.",
  },
  "salon-owner": {
    src: "/template-photos/african/salon-owner.jpg",
    alt: "Woman standing in a modern beauty shop, smiling confidently beside shelves of cosmetics.",
  },
  "spa-mask": {
    src: "/template-photos/african/spa-mask.jpg",
    alt: "Crop African American female with brown eyes cleansing pores with mud mask and looking away",
  },
  "spa-treatment": {
    src: "/template-photos/african/spa-treatment.jpg",
    alt: "A woman enjoying a peaceful spa treatment, lying topless with eyes closed on a white towel.",
  },
  "spa-care": {
    src: "/template-photos/african/spa-care.jpg",
    alt: "Portrait of a woman with a facial mask in a calm indoor setting, emphasizing skincare routine.",
  },
  "doctor-team": {
    src: "/template-photos/african/doctor-team.jpg",
    alt: "Black male and female doctors collaborating in a medical clinic with a tablet.",
  },
  "doctor-smile": {
    src: "/template-photos/african/doctor-smile.jpg",
    alt: "Cheerful male doctor wearing eyeglasses and a stethoscope, illustrating health care professionalism.",
  },
  school: {
    src: "/template-photos/african/school.jpg",
    alt: "Engaged students in uniforms attentively participating in a classroom setting.",
  },
  community: {
    src: "/template-photos/african/community.jpg",
    alt: "Smiling African family dressed in vibrant traditional clothing, sharing a joyful moment outdoors in Nigeria.",
  },
  family: {
    src: "/template-photos/african/family.jpg",
    alt: "A joyful moment of family bonding captured in a warm embrace indoors.",
  },
  music: {
    src: "/template-photos/african/music.jpg",
    alt: "Energetic black female singer in red dress performing passionately on stage with a microphone.",
  },
  fitness: {
    src: "/template-photos/african/fitness.jpg",
    alt: "Confident woman in activewear lifting dumbbells outdoors, embracing fitness and healthy lifestyle.",
  },
  chef: {
    src: "/template-photos/african/chef.jpg",
    alt: "Two chefs busy preparing dishes in a professional kitchen in Nakuru, Kenya.",
  },
  "chef-craft": {
    src: "/template-photos/african/chef-craft.jpg",
    alt: "Close-up of a chef seasoning an avocado dish, adding a touch of culinary art to gourmet cooking.",
  },
  wedding: {
    src: "/template-photos/african/wedding.jpg",
    alt: "Stunning Nigerian bride in traditional attire with rich cultural elements.",
  },
  travel: {
    src: "/template-photos/african/travel.jpg",
    alt: "Stylish African woman with headwrap and sunglasses posing by the rocks. Fashionable and serene outdoor scene.",
  },
  "travel-smile": {
    src: "/template-photos/african/travel-smile.jpg",
    alt: "Smiling woman in casual attire with suitcase and passport on yellow background, ready for travel.",
  },
  construction: {
    src: "/template-photos/african/construction.jpg",
    alt: "From below of African American man in helmet with hammer building house at work",
  },
  mechanic: {
    src: "/template-photos/african/mechanic.jpg",
    alt: "Positive young black male auto mechanic in comfortable clothes repairing vehicle during work in garage",
  },
  "barber-craft": {
    src: "/template-photos/african/barber-craft.jpg",
    alt: "Professional barber giving a precise haircut to a client in a stylish barbershop setting.",
  },
  "barber-care": {
    src: "/template-photos/african/barber-care.jpg",
    alt: "Barber expertly designs hairstyle for senior client using hair clippers in modern barbershop.",
  },
  "barber-welcome": {
    src: "/template-photos/african/barber-welcome.jpg",
    alt: "Professional barber drapes apron on client in stylish salon, preparing for a haircut session.",
  },
  "portrait-man": {
    src: "/template-photos/african/portrait-man.jpg",
    alt: "Close-up portrait of a man with an afro hairstyle against a vibrant red background.",
  },
  "portrait-elder": {
    src: "/template-photos/african/portrait-elder.jpg",
    alt: "Black and white portrait of a man in traditional African attire with a turban.",
  },
} as const;
type ReviewedPhoto = keyof typeof reviewedTemplatePhotos;
const templatePhotoSets: Record<string, readonly ReviewedPhoto[]> = {
  "Legal & Professional": ["business-professional", "lawyer", "lawyer-smile"],
  "Faith & Community": ["community", "family", "school"],
  Education: ["school", "community", "family"],
  "Music & Creative": ["music", "portrait-fashion", "portrait-braids"],
  "Beauty & Wellness": ["salon-owner", "portrait-braids", "portrait-fashion"],
  "Property & Services": ["construction", "business-woman", "mechanic"],
  "Food & Hospitality": ["chef", "chef-craft", "travel"],
  "Retail & Lifestyle": [
    "portrait-fashion",
    "business-elegance",
    "salon-owner",
  ],
  "Health & Care": ["doctor-team", "doctor-smile", "business-professional"],
};
for (const template of websiteTemplates) {
  const doc = template.document;
  if (doc.blank || template.kind === "blank") continue;
  const source = template.sourceId || template.id;
  const specific: Record<string, readonly ReviewedPhoto[]> = {
    "law-firm-counsel": ["business-professional", "lawyer", "lawyer-smile"],
    "family-law": ["family", "business-professional", "lawyer-smile"],
    "med-spa": ["spa-mask", "spa-care", "spa-treatment"],
    "spa-solace": ["spa-treatment", "spa-care", "spa-mask"],
    "barber-monochrome": ["barber-craft", "barber-care", "barber-welcome"],
    fitness: ["fitness", "portrait-man", "portrait-braids"],
    travel: ["travel", "travel-smile", "portrait-fashion"],
    events: ["wedding", "community", "family"],
    "auto-service": ["mechanic", "mechanic", "business-woman"],
    construction: ["construction", "business-woman", "business-professional"],
    "real-estate": [
      "business-woman",
      "business-professional",
      "business-elegance",
    ],
    photography: ["portrait-braids", "portrait-fashion", "portrait-elder"],
    hotel: ["travel", "chef", "travel-smile"],
  };
  const names =
    specific[source] ||
    templatePhotoSets[template.category] ||
    templatePhotoSets["Legal & Professional"];
  const photo = (index: number) =>
    reviewedTemplatePhotos[names[index % names.length]];
  doc.heroImage = photo(0).src;
  if (doc.aboutImage) doc.aboutImage = photo(1).src;
  doc.gallery = doc.gallery.map((item, index) => ({
    ...item,
    ...photo(index),
  }));
  doc.offerings = doc.offerings.map((item, index) =>
    item.image ? { ...item, image: photo(index).src } : item,
  );
  if (doc.beauty) {
    doc.beauty.aboutImage = photo(1).src;
    const portraits: readonly ReviewedPhoto[] =
      doc.beauty.design === "barber"
        ? ["portrait-man", "portrait-elder", "barber-welcome"]
        : ["salon-owner", "portrait-fashion", "portrait-braids"];
    doc.beauty.stylists = doc.beauty.stylists.map((person, index) => ({
      ...person,
      image: reviewedTemplatePhotos[portraits[index % portraits.length]].src,
    }));
  }
}

// Original dressmaker starter, informed by the supplied November reference archive.
// Add after the category photo pass so its reviewed fashion-specific images stay intact.
const atelierPhoto = (name: string) =>
  `/template-photos/african/atelier-${name}.jpg`;
const dressmakerDocument: WebsiteDocument = {
  ...JSON.parse(
    JSON.stringify(websiteTemplates.find((t) => t.id === "fashion")!.document),
  ),
  design: "dressmaker",
  demoContent: true,
  brandName: "Élan Atelier",
  eyebrow: "Bespoke dressmaking · Bridal & occasionwear",
  headline: "Made to be\nremembered.",
  intro:
    "A dress that feels like you. Thoughtfully designed, carefully fitted, and made for the moments you’ll keep forever.",
  ctaLabel: "Request a consultation",
  accent: "#686b55",
  paper: "#f5f4ed",
  ink: "#292b23",
  heroImage: atelierPhoto("bride"),
  seoTitle: "Élan Atelier | Bespoke Bridal & Occasionwear",
  seoDescription:
    "Discover bespoke bridal dresses and occasionwear at Élan Atelier. Explore the collection, our dressmaking process and start your personal consultation.",
  aboutTitle: "A little poetry in every stitch.",
  aboutText:
    "We begin with a conversation, a feeling, a moment you want to remember. From the first sketch to the final fitting, your story shapes every detail.\n\nOur atelier brings considered silhouettes, beautiful fabrics and thoughtful craftsmanship together to create something entirely yours.",
  offeringsTitle: "From our atelier",
  offerings: [
    {
      title: "The Ivory Story",
      description:
        "A considered bridal silhouette, created around your movement, your personality and your celebration. Discuss fabrics, finishing and fitting at your consultation.",
      image: atelierPhoto("veil"),
      price: "Made to order · Enquire for a personal quote",
    },
    {
      title: "The Silver Hour",
      description:
        "Fluid occasionwear with a sculptural finish. A starting point for a personal design, with the fit, length and details considered together.",
      image: atelierPhoto("silk"),
      price: "Made to order · Enquire for a personal quote",
    },
    {
      title: "The Golden Muse",
      description:
        "Expressive volume and a joyful colour story for a moment that deserves to be remembered. Explore your own interpretation with the atelier.",
      image: atelierPhoto("sun"),
      price: "Made to order · Enquire for a personal quote",
    },
    {
      title: "The Blue Reverie",
      description:
        "Soft structure and considered layers, shaped for your occasion. Discover a personal approach to colour, coverage and finishing.",
      image: atelierPhoto("blue"),
      price: "Made to order · Enquire for a personal quote",
    },
  ],
  featureTitle: "Our journey together",
  featureText:
    "A personal process, with room to dream and time to get the details right.",
  featureItems: [
    "The conversation — Tell us about your occasion, your inspiration and how you want to feel.",
    "The creation — We explore silhouette, fabric and finishing, then shape the design around you.",
    "The final fitting — Thoughtful adjustments bring everything together, ready for your moment.",
  ],
  galleryTitle: "In the making",
  gallery: [
    {
      src: atelierPhoto("studio"),
      alt: "Fashion designers working in a light-filled atelier",
      category: "The atelier",
    },
    {
      src: atelierPhoto("hands"),
      alt: "Close-up of hands guiding fabric through a sewing machine in Lagos",
      category: "Made with intention",
    },
    {
      src: atelierPhoto("mirror"),
      alt: "Bride admiring her dress in a mirror in black and white",
      category: "The finishing touch",
    },
    {
      src: atelierPhoto("work"),
      alt: "Seamstress working with fabric at an industrial sewing machine",
      category: "A slower kind of craft",
    },
  ],
  faqTitle: "Before we begin",
  faqs: [
    {
      question: "How does a bespoke commission begin?",
      answer:
        "Start with a consultation enquiry. Share your occasion, preferred date and any inspiration. The atelier will discuss the design process and confirm the next steps with you.",
    },
    {
      question: "Can I personalise a look from the collection?",
      answer:
        "The collection offers a starting point for a conversation. Fabric, colour, fit and finishing are discussed together before a commission is agreed.",
    },
    {
      question: "When should I enquire?",
      answer:
        "Get in touch as early as possible. Your atelier will confirm current availability, fitting requirements and a realistic lead time before you commit.",
    },
  ],
  contactTitle: "Let’s make it yours.",
  contactText:
    "Tell us about the moment you’re dressing for. We’d love to hear your ideas and help you explore what comes next.",
  serviceAreas: ["Your city · By appointment"],
  socials: [],
  reviews: [],
};
websiteTemplates.push({
  id: "dressmaker-atelier",
  name: "Dressmaker — Élan Atelier",
  category: "Retail & Lifestyle",
  layout: "catalogue",
  kind: "website",
  sourceId: "dressmaker-atelier",
  edition: "Bespoke",
  sectionOrder: ["about", "offerings", "feature", "gallery", "faq", "areas"],
  document: dressmakerDocument,
});

const jewelleryPhoto = (name: string) =>
  `/template-photos/african/jewel-${name}.jpg`;
const jewelleryDocument: WebsiteDocument = {
  ...JSON.parse(JSON.stringify(dressmakerDocument)),
  design: "jewellery",
  brandName: "Nacre & Gold",
  eyebrow: "Jewellery, with feeling.",
  headline: "Small details.\nExtraordinary days.",
  intro:
    "Considered pieces for your own kind of beautiful. Discover sculptural forms, soft details and the everyday pleasure of wearing something you love.",
  ctaLabel: "Explore the collection",
  accent: "#8c7550",
  paper: "#faf9f6",
  ink: "#24231f",
  heroImage: jewelleryPhoto("hero"),
  aboutImage: jewelleryPhoto("profile"),
  seoTitle: "Nacre & Gold | Considered Jewellery & Personal Style",
  seoDescription:
    "Explore the Nacre & Gold jewellery collection: earrings, necklaces and rings. Discover our story, find your favourite piece and enquire with the boutique.",
  aboutTitle: "The beauty of a personal detail.",
  aboutText:
    "Jewellery can hold a little of who we are: a favourite shape, a familiar texture, a feeling we return to. Nacre & Gold is a demonstration boutique inspired by those quiet, personal connections.\n\nUse this space to tell your own story, introduce your approach to choosing pieces and help customers understand what makes your collection yours.",
  offeringsTitle: "The considered edit",
  offerings: [
    {
      title: "Sculpted Leaf Earrings",
      description:
        "An organic silhouette with a softly textured finish. Ask the boutique about the material, dimensions, care and current availability before ordering.",
      category: "Earrings",
      image: jewelleryPhoto("hoops"),
      price: "Enquire for price",
    },
    {
      title: "The Ripple Hoops",
      description:
        "A sculptural pair with fluid curves and a light-catching surface. Enquire for verified product details, sizing and a personal quotation.",
      category: "Earrings",
      image: jewelleryPhoto("drop"),
      price: "Enquire for price",
    },
    {
      title: "The Fine Line Chain",
      description:
        "A clean, considered chain to wear your own way. The boutique can confirm the composition, length, fastening and available options.",
      category: "Necklaces",
      image: jewelleryPhoto("chain"),
      price: "Enquire for price",
    },
    {
      title: "The Keepsake Pendant",
      description:
        "A small statement with a thoughtful setting. Contact the boutique to discuss the piece, its specifications and your preferred delivery or collection arrangements.",
      category: "Necklaces",
      image: jewelleryPhoto("pendant"),
      price: "Enquire for price",
    },
    {
      title: "The Lightcatcher Ring",
      description:
        "A bright focal point in a classic silhouette. Request confirmed stone and metal specifications, sizing advice and availability directly from the boutique.",
      category: "Rings",
      image: jewelleryPhoto("solitaire"),
      price: "Enquire for price",
    },
    {
      title: "The Parallel Rings",
      description:
        "A complementary pair with a modern profile. Ask about sizing, materials, finishing and personal ordering options before making a purchase.",
      category: "Rings",
      image: jewelleryPhoto("rings"),
      price: "Enquire for price",
    },
  ],
  featureTitle: "A little light, every day.",
  featureText:
    "Expressive shapes. Thoughtful details. Jewellery that leaves room for you.",
  featureItems: [
    "Find your form — Explore the edit and discover the shapes you are drawn to.",
    "Ask the details — Confirm the materials, measurements and availability with your boutique.",
    "Make it personal — Discuss sizing, gifting and how you would like to receive your piece.",
  ],
  galleryTitle: "Worn your way",
  gallery: [
    {
      src: jewelleryPhoto("profile"),
      alt: "Profile portrait featuring an ornate earring and carefully braided hair",
      category: "A sculptural expression",
    },
    {
      src: jewelleryPhoto("editorial"),
      alt: "Fashion portrait with expressive gold-toned rings and statement earrings",
      category: "Everyday expression",
    },
    {
      src: jewelleryPhoto("hero"),
      alt: "Portrait with intricate earrings and warm, elegant styling",
      category: "The finishing detail",
    },
  ],
  faqTitle: "Care, sizing & ordering",
  faqs: [
    {
      question: "How do I order a piece?",
      answer:
        "Open a piece and send an enquiry to the boutique. Confirm its price, specifications and availability, then agree the payment and delivery or collection arrangements directly with the business.",
    },
    {
      question: "How should I care for my jewellery?",
      answer:
        "Care depends on the exact materials and finish. Ask the boutique for the manufacturer’s care instructions for your piece. Store pieces separately and check care guidance before using cleaning products.",
    },
    {
      question: "Can you help with ring sizes or a gift?",
      answer:
        "Share your requirements with the boutique before ordering. The business can confirm its sizing guidance, packaging options and any applicable exchange or adjustment policy.",
    },
  ],
  contactTitle: "Let’s find your next favourite.",
  contactText:
    "Ask about a piece, discuss a gift or find out more about the collection. Your boutique will confirm product details and ordering arrangements with you.",
  serviceAreas: ["Your city · Visits by arrangement"],
  socials: [],
  reviews: [],
};
websiteTemplates.push({
  id: "jewellery-luxe",
  name: "Jewellery Store — Nacre & Gold",
  category: "Retail & Lifestyle",
  layout: "catalogue",
  kind: "website",
  sourceId: "jewellery-luxe",
  edition: "Luxe",
  sectionOrder: ["offerings", "about", "feature", "gallery", "faq", "areas"],
  document: jewelleryDocument,
});

// Original November 9 starters. Reference screenshots guide the composition;
// editable text and licensed photographs remain part of the shared catalogue.
const occasionPhoto = (name: string) => `/template-photos/african/${name}.jpg`;
const bridalDocument: WebsiteDocument = {
  ...JSON.parse(
    JSON.stringify(
      websiteTemplates.find((t) => t.id === "hair-salon")!.document,
    ),
  ),
  brandName: "Aura Bridal",
  eyebrow: "Bridal beauty, thoughtfully yours",
  headline: "Your radiant\nbeginning awaits.",
  intro:
    "A calm moment. A look that feels like you. Considered bridal makeup and hairstyling for your most personal celebration.",
  ctaLabel: "Discover your bridal look",
  accent: "#756553",
  paper: "#fcfaf6",
  ink: "#302e29",
  heroImage: occasionPhoto("atelier-bride"),
  seoTitle: "Aura Bridal | Bridal Makeup & Hairstyling",
  seoDescription:
    "Explore Aura Bridal’s personal approach to wedding makeup and hairstyling. Discover bridal services, browse the gallery and request a consultation.",
  aboutTitle: "Beauty that feels like you.",
  aboutText:
    "Your wedding morning should feel unhurried. We make room to listen, understand your inspiration and create a look that lets you feel completely yourself.\n\nFrom a first conversation to your final touch-up, we bring a considered approach to skin, texture and finishing. Every detail begins with you.",
  offeringsTitle: "The Aura Bridal experience",
  offerings: [
    {
      title: "Bespoke bridal makeup",
      slug: "bridal-makeup",
      description:
        "A personal makeup look shaped around your skin, your style and the way you want to feel. Explore colour, coverage and finishing at a consultation.",
      image: occasionPhoto("atelier-veil"),
      price: "Personal quote after consultation",
      duration: "Timing agreed with your artist",
      benefits: [
        "Personal beauty consultation",
        "A considered skin-preparation plan",
        "Makeup tailored to your celebration",
      ],
      preparation:
        "Share your wedding date, location, inspiration and any skin sensitivities when you enquire.",
    },
    {
      title: "Considered bridal hairstyling",
      slug: "bridal-hairstyling",
      description:
        "From natural texture to a carefully sculpted silhouette, discover hairstyling that works with your dress, veil and personal expression.",
      image: occasionPhoto("atelier-mirror"),
      price: "Personal quote after consultation",
      duration: "Timing agreed with your stylist",
      benefits: [
        "A conversation about your hair and accessories",
        "Personal styling direction",
        "A finish considered for your celebration",
      ],
      preparation:
        "Tell us about your hair, chosen accessories and any styles you would like to explore.",
    },
    {
      title: "Your bridal circle",
      slug: "bridal-circle",
      description:
        "A thoughtful beauty plan for the people celebrating beside you. Discuss your group, the morning’s schedule and a shared direction with room for everyone’s individuality.",
      image: occasionPhoto("wedding"),
      price: "Group quote on enquiry",
      duration: "Schedule confirmed for your group",
      benefits: [
        "A shared beauty consultation",
        "An agreed getting-ready schedule",
        "Individual finishing touches",
      ],
      preparation:
        "Include the number of guests, getting-ready location and ceremony time in your enquiry.",
    },
  ],
  galleryTitle: "A glimpse of bridal bliss",
  gallery: [
    {
      src: occasionPhoto("atelier-veil"),
      alt: "Smiling African bride in a white dress and delicate veil",
      category: "The joyful moment",
    },
    {
      src: occasionPhoto("atelier-mirror"),
      alt: "Black bride admiring her reflection in a mirror",
      category: "The quiet preparation",
    },
    {
      src: occasionPhoto("atelier-bride"),
      alt: "African bride seated in an elegant wedding dress",
      category: "The personal finish",
    },
    {
      src: occasionPhoto("wedding"),
      alt: "Nigerian bride wearing richly detailed traditional wedding attire",
      category: "Your own expression",
    },
  ],
  featureTitle: "A little care, at every step.",
  featureText:
    "A thoughtful beauty experience, from your first idea to the day itself.",
  featureItems: [
    "Share your inspiration and the details of your celebration.",
    "Explore a personal look and agree your beauty plan.",
    "Enjoy the moment, with every finishing detail considered.",
  ],
  faqTitle: "Before your bridal appointment",
  faqs: [
    {
      question: "How do I begin?",
      answer:
        "Send a consultation request with your date, location and the services you are considering. Your artist will respond with availability and next steps before a booking is agreed.",
    },
    {
      question: "Can I arrange a trial?",
      answer:
        "Ask about a trial when you enquire. The studio will confirm what is available, what is included and any separate cost before you commit.",
    },
    {
      question: "Do you travel to wedding locations?",
      answer:
        "Share your getting-ready location and schedule. Your artist will confirm the service area, travel arrangements and any additional charges with you.",
    },
  ],
  contactTitle: "Let’s begin your story.",
  contactText:
    "Tell us about your celebration. Share your ideas, your wedding date and the little details that matter to you.",
  serviceAreas: [
    "Your city · By appointment",
    "Wedding-location visits by arrangement",
  ],
  socials: [],
  reviews: [],
  beauty: {
    version: 2,
    design: "bridal",
    demoContent: true,
    aboutImage: occasionPhoto("atelier-veil"),
    philosophy: [
      "Your own kind of beautiful",
      "A calm, personal experience",
      "Every complexion, thoughtfully considered",
    ],
    stylists: [],
    hours: [
      {
        day: "Consultations & wedding dates",
        hours: "By appointment · availability confirmed personally",
      },
    ],
    contact: { phone: "", email: "", address: "", whatsapp: "", mapUrl: "" },
    pages: [
      {
        path: "",
        title: "Aura Bridal | Bridal Makeup & Hairstyling",
        description:
          "Explore Aura Bridal’s personal approach to wedding makeup and hairstyling. Discover bridal services, browse the gallery and request a consultation.",
      },
      {
        path: "about",
        title: "Our Bridal Beauty Approach | Aura Bridal",
        description:
          "Meet the thoughtful approach behind Aura Bridal: personal beauty consultations, considered finishing and a calm experience shaped around your wedding.",
      },
      {
        path: "services",
        title: "Bridal Makeup & Hair Services | Aura Bridal",
        description:
          "Discover personal bridal makeup, hairstyling and beauty for your bridal circle. Explore what each service includes before requesting your consultation.",
      },
      {
        path: "gallery",
        title: "The Bridal Beauty Gallery | Aura Bridal",
        description:
          "Explore a gallery of bridal beauty inspiration, from joyful white-wedding moments to traditional Nigerian celebrations and considered personal finishing.",
      },
      {
        path: "book",
        title: "Request a Bridal Consultation | Aura Bridal",
        description:
          "Share your wedding date, beauty inspiration and preferred bridal services with Aura Bridal. Your artist will confirm availability and next steps personally.",
      },
      {
        path: "contact",
        title: "Contact the Bridal Studio | Aura Bridal",
        description:
          "Start a conversation with Aura Bridal about your wedding makeup and hair. Share your celebration details, location and questions with the bridal studio.",
      },
    ],
  },
};
websiteTemplates.push({
  id: "bridal-aura",
  name: "Bridal Beauty — Aura",
  category: "Beauty & Wellness",
  layout: "portrait",
  kind: "website",
  sourceId: "bridal-aura",
  edition: "Editorial",
  sectionOrder: [
    "about",
    "offerings",
    "gallery",
    "reviews",
    "feature",
    "faq",
    "areas",
  ],
  document: bridalDocument,
});

const nailDocument: WebsiteDocument = {
  ...JSON.parse(JSON.stringify(bridalDocument)),
  brandName: "Claw Culture",
  eyebrow: "Independent nail art & considered care",
  headline: "Where art\nmeets edge.",
  intro:
    "For the expressive, the experimental, the unapologetically you. Personal nail art, thoughtful prep and a little everyday rebellion.",
  ctaLabel: "Find your next set",
  accent: "#ed7750",
  paper: "#eeeae4",
  ink: "#211d18",
  heroImage: occasionPhoto("nail-muse"),
  seoTitle: "Claw Culture | Nail Art & Manicure Studio",
  seoDescription:
    "Discover expressive nail art and considered manicure care at Claw Culture. Explore our signature services, browse the gallery and request an appointment.",
  aboutTitle: "Small canvas. Big personality.",
  aboutText:
    "We see nails as a place to play. A flash of colour, an unexpected detail, a tiny artwork that goes everywhere you do.\n\nOur studio pairs expressive design with a thoughtful approach to preparation and care. Bring your inspiration. We’ll help you find your own finish.",
  offeringsTitle: "Our signature craft",
  offerings: [
    {
      title: "Chrome & effects",
      slug: "chrome-effects",
      description:
        "Explore reflective finishes, soft shimmer and a little unexpected shine. Choose a direction with your artist and build a set that feels like you.",
      image: occasionPhoto("nail-detail"),
      price: "Quote confirmed before your appointment",
      duration: "Length of visit confirmed on enquiry",
      benefits: [
        "Personal finish consultation",
        "Shape and colour considered together",
        "A finish agreed before work begins",
      ],
      preparation:
        "Tell us about your current nails, any existing product and your inspiration when you enquire.",
    },
    {
      title: "Hand-painted art",
      slug: "hand-painted-art",
      description:
        "Tiny details with a point of view. From a single accent to a full set of personal artwork, discuss your ideas and agree the design with your artist.",
      image: occasionPhoto("nail-pink"),
      price: "Personal quote for your chosen design",
      duration: "Timing depends on your design",
      benefits: [
        "An inspiration-led design conversation",
        "Artwork tailored to your chosen shape",
        "A clear quote before your visit",
      ],
      preparation:
        "Share inspiration images and let us know whether you are planning a new set or a refresh.",
    },
    {
      title: "Manicure & care",
      slug: "manicure-care",
      description:
        "A considered reset for hands and nails. Discuss your preferences, choose your shape and leave with a finish you can make your own.",
      image: occasionPhoto("nail-care"),
      price: "Enquire for current services and prices",
      duration: "Appointment length confirmed personally",
      benefits: [
        "A conversation about your nail care",
        "Thoughtful shaping and preparation",
        "Personal aftercare guidance",
      ],
      preparation:
        "Mention any sensitivities, nail concerns or existing product so your artist can advise you.",
    },
  ],
  galleryTitle: "The canvas collection",
  gallery: [
    {
      src: occasionPhoto("nail-pink"),
      alt: "Dark-skinned hand with softly coloured pink nail art",
      category: "Colour stories",
    },
    {
      src: occasionPhoto("nail-detail"),
      alt: "African model’s hand showing a polished metallic manicure",
      category: "A little shine",
    },
    {
      src: occasionPhoto("nail-portrait"),
      alt: "African woman in a white headscarf showing her expressive manicure",
      category: "Personal expression",
    },
    {
      src: occasionPhoto("nail-care"),
      alt: "A nail artist carefully shaping a dark-skinned client’s nails",
      category: "The craft",
    },
  ],
  featureTitle: "Ready for your next expression?",
  featureText: "Bring an idea. Find your finish. Make it your own.",
  featureItems: [
    "Show us what caught your eye.",
    "Agree your shape, finish and design with your artist.",
    "Leave with personal care guidance for your new set.",
  ],
  faqTitle: "Before you take a seat",
  faqs: [
    {
      question: "Can I bring my own inspiration?",
      answer:
        "Absolutely. Share a few ideas when you enquire so your artist can discuss the design, appointment time and quote with you.",
    },
    {
      question: "Do I need to remove my current set?",
      answer:
        "Tell us what is currently on your nails. The studio will advise on removal or preparation and confirm any additional time or cost before you book.",
    },
    {
      question: "Is my appointment confirmed when I send a request?",
      answer:
        "Sending a request starts a conversation. The studio confirms availability, your chosen service and any booking arrangements separately.",
    },
  ],
  contactTitle: "Your next set starts here.",
  contactText:
    "Tell us what you’re dreaming of. Share your preferred date and service, and the studio will get back to you with the details.",
  serviceAreas: ["Your city · Studio appointments"],
  beauty: {
    ...JSON.parse(JSON.stringify(bridalDocument.beauty)),
    design: "nail",
    aboutImage: occasionPhoto("nail-artist"),
    philosophy: [
      "Thoughtful prep, expressive finish",
      "Your ideas, made personal",
      "A little everyday art",
    ],
    hours: [
      {
        day: "Studio visits",
        hours: "By appointment · ask for current opening hours",
      },
    ],
    pages: [
      {
        path: "",
        title: "Claw Culture | Nail Art & Manicure Studio",
        description:
          "Discover expressive nail art and considered manicure care at Claw Culture. Explore our signature services, browse the gallery and request an appointment.",
      },
      {
        path: "about",
        title: "Our Nail Studio & Approach | Claw Culture",
        description:
          "Get to know Claw Culture’s approach to nail art: thoughtful preparation, personal design conversations and expressive finishes shaped around your ideas.",
      },
      {
        path: "services",
        title: "Nail Art & Manicure Services | Claw Culture",
        description:
          "Explore chrome effects, personal hand-painted nail art and manicure care at Claw Culture. Discuss your inspiration, design and quote before your visit.",
      },
      {
        path: "gallery",
        title: "The Nail Art Gallery | Claw Culture",
        description:
          "Find inspiration in Claw Culture’s nail art gallery, with personal colour stories, reflective finishes and a closer look at the craft behind every set.",
      },
      {
        path: "book",
        title: "Request a Nail Appointment | Claw Culture",
        description:
          "Ready for your next set? Share your preferred nail service, date and inspiration with Claw Culture. The studio will confirm your appointment separately.",
      },
      {
        path: "contact",
        title: "Contact the Nail Studio | Claw Culture",
        description:
          "Talk to Claw Culture about your next manicure or nail-art idea. Find studio contact details, opening arrangements and send your questions to the team.",
      },
    ],
  },
};
websiteTemplates.push({
  id: "nail-culture",
  name: "Nail Studio — Claw Culture",
  category: "Beauty & Wellness",
  layout: "studio",
  kind: "website",
  sourceId: "nail-culture",
  edition: "Expressive",
  sectionOrder: [
    "offerings",
    "gallery",
    "reviews",
    "about",
    "feature",
    "faq",
    "areas",
  ],
  document: nailDocument,
});

const fioraDocument: WebsiteDocument = {
  ...JSON.parse(JSON.stringify(bridalDocument)),
  brandName: "Fiora Locks",
  eyebrow: "Personal length. Considered texture.",
  headline: "The length you’ve\nlonged for.",
  intro:
    "A personal approach to extensions, beautiful blending and the finish that feels like you. Begin with a conversation about your hair.",
  ctaLabel: "Find your perfect match",
  accent: "#65594b",
  paper: "#ffffff",
  ink: "#181916",
  heroImage: occasionPhoto("fiora-hero"),
  seoTitle: "Fiora Locks | Hair Extensions & Personal Styling",
  seoDescription:
    "Discover a personal approach to hair extensions at Fiora Locks. Explore fitting options, browse hair inspiration and request your studio consultation.",
  aboutTitle: "More than length. A little more you.",
  aboutText:
    "Your hair tells its own story. We make space to understand what you love, what you want to change and how your hair fits into everyday life.\n\nFrom a conversation about texture to a thoughtful fitting plan, the process is personal. We’ll discuss the available options, maintenance and next steps before anything is agreed.",
  offeringsTitle: "Find your perfect match",
  offerings: [
    {
      title: "Tape-in extensions",
      slug: "tape-in-extensions",
      description:
        "Explore a fitting option for a personal length and finish. Your stylist will discuss suitability, blending and maintenance before recommending a plan.",
      image: occasionPhoto("fiora-profile"),
      price: "Personal quote after consultation",
      duration: "Timing agreed at consultation",
      benefits: [
        "Personal hair consultation",
        "A conversation about blending and placement",
        "An agreed maintenance plan",
      ],
      preparation:
        "Tell your stylist about your current hair, existing extensions and any sensitivities before your visit.",
    },
    {
      title: "Weft fitting",
      slug: "weft-fitting",
      description:
        "A considered approach to fuller-looking length, with the method and placement discussed around your own hair. Find out what a fitting and ongoing care would involve.",
      image: occasionPhoto("fiora-hero"),
      price: "Personal quote after consultation",
      duration: "Timing agreed at consultation",
      benefits: [
        "A discussion about the available fitting methods",
        "Colour and texture planning",
        "Clear aftercare and appointment advice",
      ],
      preparation:
        "Share your inspiration and hair history so your stylist can discuss appropriate options with you.",
    },
    {
      title: "Clip-in styling",
      slug: "clip-in-styling",
      description:
        "Discover an occasional change of length or volume with a personal styling conversation. Explore placement, blending and a finish suited to your occasion.",
      image: occasionPhoto("fiora-copper"),
      price: "Enquire for current options",
      duration: "Visit length confirmed on enquiry",
      benefits: [
        "An occasion-led styling conversation",
        "A personal discussion about your finish",
        "Guidance on everyday handling",
      ],
      preparation:
        "Let us know whether you already have a set, and tell us about the occasion you are styling for.",
    },
    {
      title: "Your hair consultation",
      slug: "hair-consultation",
      description:
        "Start with a little clarity. Talk through length, texture, colour, your routine and the options you want to understand before choosing your next step.",
      image: occasionPhoto("fiora-smile"),
      price: "Ask the studio about consultation arrangements",
      duration: "By appointment",
      benefits: [
        "Time to share your ideas",
        "A realistic conversation about your options",
        "A clear next step and personal quote",
      ],
      preparation:
        "Bring your questions and a few inspiration photographs. No fitting or purchase is confirmed by sending an enquiry.",
    },
  ],
  galleryTitle: "A glimpse of your next chapter",
  gallery: [
    {
      src: occasionPhoto("fiora-copper"),
      alt: "African woman with long copper-coloured hair in a studio portrait",
      category: "Warm tones",
    },
    {
      src: occasionPhoto("fiora-profile"),
      alt: "African woman with long straight dark hair and a considered natural finish",
      category: "Quiet definition",
    },
    {
      src: occasionPhoto("fiora-editorial"),
      alt: "African woman with long hair in an editorial studio portrait",
      category: "Personal expression",
    },
    {
      src: occasionPhoto("fiora-smile"),
      alt: "Smiling African woman with long dark hair against a light background",
      category: "Everyday ease",
    },
    {
      src: occasionPhoto("fiora-hero"),
      alt: "Close-up portrait showing an African woman’s sleek dark hair",
      category: "Your own finish",
    },
  ],
  featureTitle: "Considered colour. Personal texture.",
  featureText:
    "Explore the possibilities together. Your shade, texture and fitting plan are confirmed with your stylist.",
  featureItems: [
    "Share your inspiration, your routine and the finish you have in mind.",
    "Explore colour, texture and fitting options with your stylist.",
    "Agree a personal plan, with clear maintenance and care advice.",
  ],
  faqTitle: "Before your new chapter",
  faqs: [
    {
      question: "How do I choose a fitting method?",
      answer:
        "Begin with a consultation. Your stylist will discuss your hair, preferences and routine before explaining the available methods, suitability and maintenance.",
    },
    {
      question: "Can I ask about a particular colour or texture?",
      answer:
        "Yes. Share your inspiration when you enquire. Available options, a personal match and any colour work are confirmed with your stylist before a fitting is booked.",
    },
    {
      question: "How do I look after my extensions?",
      answer:
        "Ask your stylist for care instructions for your chosen hair and fitting method. Your maintenance needs and return appointments are discussed as part of your personal plan.",
    },
  ],
  contactTitle: "Ready for your next chapter?",
  contactText:
    "Tell us about the hair you’re dreaming of. Share your ideas, preferred date and the questions you would like to explore.",
  beauty: {
    ...JSON.parse(JSON.stringify(bridalDocument.beauty)),
    design: "extensions",
    aboutImage: occasionPhoto("fiora-profile"),
    philosophy: [
      "A personal conversation before every plan",
      "Your texture, your colour, your routine",
      "A considered finish and clear care guidance",
    ],
    hours: [
      {
        day: "Studio & fitting visits",
        hours: "By appointment · ask for current availability",
      },
    ],
    pages: [
      {
        path: "",
        title: "Fiora Locks | Hair Extensions & Personal Styling",
        description:
          "Discover a personal approach to hair extensions at Fiora Locks. Explore fitting options, browse hair inspiration and request your studio consultation.",
      },
      {
        path: "about",
        title: "Our Hair Studio & Personal Approach | Fiora Locks",
        description:
          "Explore the thoughtful approach at Fiora Locks: personal hair consultations, considered fitting choices and a finish shaped around your texture and routine.",
      },
      {
        path: "services",
        title: "Extension Fitting & Hair Consultations | Fiora Locks",
        description:
          "Explore tape-in extensions, weft fitting, clip-in styling and hair consultations at Fiora Locks. Discuss suitability and a personal quote with the studio.",
      },
      {
        path: "gallery",
        title: "Hair & Extension Inspiration Gallery | Fiora Locks",
        description:
          "Browse the Fiora Locks inspiration gallery for personal colour, texture and styling ideas, then speak to the studio about the finish you have in mind.",
      },
      {
        path: "book",
        title: "Request a Hair Consultation | Fiora Locks",
        description:
          "Share your hair inspiration, preferred service and visit date with Fiora Locks. The studio will confirm availability, suitability and arrangements with you.",
      },
      {
        path: "contact",
        title: "Contact the Hair Studio | Fiora Locks",
        description:
          "Start a conversation with Fiora Locks about extension fitting, personal styling or your next hair consultation. Send your questions directly to the studio.",
      },
    ],
  },
};
websiteTemplates.push({
  id: "fiora-locks",
  name: "Hair Extensions — Fiora Locks",
  category: "Beauty & Wellness",
  layout: "editorial",
  kind: "website",
  sourceId: "fiora-locks",
  edition: "Editorial",
  sectionOrder: [
    "offerings",
    "gallery",
    "reviews",
    "about",
    "feature",
    "faq",
    "areas",
  ],
  document: fioraDocument,
});

const cosmeticsDocument: WebsiteDocument = {
  ...JSON.parse(JSON.stringify(jewelleryDocument)),
  design: "cosmetics",
  demoContent: true,
  brandName: "Velora Beauty",
  eyebrow: "Beauty, in your own expression",
  headline: "Define your\nradiance.",
  intro:
    "Discover a considered edit of everyday beauty. Explore colour, find your finish and make a little room for self-expression.",
  ctaLabel: "Explore the collection",
  accent: "#173e42",
  paper: "#f6f7f5",
  ink: "#173437",
  heroImage: occasionPhoto("glam-hero"),
  aboutImage: occasionPhoto("glam-complexion"),
  seoTitle: "Velora Beauty | Cosmetics, Colour & Everyday Beauty",
  seoDescription:
    "Explore the Velora Beauty cosmetics edit, from everyday skin essentials to personal colour. Browse collections, discover product details and ask the boutique.",
  aboutTitle: "Beauty, with a point of view.",
  aboutText:
    "We believe the most interesting beauty routine is your own. A familiar favourite, a new colour, a finish that feels right today.\n\nOur boutique is a place to explore, ask questions and make considered choices. Start with your preferences and discover the details of the products that catch your eye.",
  offeringsTitle: "Discover your everyday edit",
  offerings: [
    {
      title: "The daily skin edit",
      slug: "daily-skin-edit",
      category: "Skin",
      description:
        "Explore an everyday skincare selection and ask about the current products, ingredients and directions before choosing what belongs in your routine.",
      image: occasionPhoto("glam-skin"),
      price: "Enquire for current products and pricing",
      benefits: [
        "Discover the available skincare edit",
        "Ask for ingredient and use information",
        "Confirm the products that suit your preferences",
      ],
      preparation:
        "Check each product’s directions and ingredients. Ask the boutique about any sensitivities before buying.",
    },
    {
      title: "The soft-finish edit",
      slug: "soft-finish-edit",
      category: "Complexion",
      description:
        "A starting point for exploring a personal complexion finish. Ask about the current shades, textures and products available from the boutique.",
      image: occasionPhoto("glam-powder"),
      price: "Ask about shades and current pricing",
      benefits: [
        "Explore the available complexion products",
        "Discuss your preferred shade and finish",
        "Confirm the details before purchasing",
      ],
      preparation:
        "Tell the boutique about the shade and finish you are looking for. Photograph colours can vary from the actual product.",
    },
    {
      title: "The colour-story lipstick",
      slug: "colour-story-lipstick",
      category: "Colour",
      description:
        "Find a colour that feels like your own expression. Discover the available lipstick edit and enquire about shades, finishes and product details.",
      image: occasionPhoto("glam-lip"),
      price: "Enquire for available shades and prices",
      benefits: [
        "Explore the current lipstick edit",
        "Ask about colour and finish options",
        "Confirm availability with the boutique",
      ],
      preparation:
        "Ask about shade availability and ingredient information before agreeing an order.",
    },
    {
      title: "The expressive eye edit",
      slug: "expressive-eye-edit",
      category: "Colour",
      description:
        "A little definition or a new colour story. Explore the eye-makeup selection and ask the boutique about the palettes and shades currently available.",
      image: occasionPhoto("glam-eyes"),
      price: "Enquire for current selection and pricing",
      benefits: [
        "Discover the eye-makeup collection",
        "Explore the available colour stories",
        "Ask for product directions and details",
      ],
      preparation:
        "Check the product instructions and intended use. Your boutique can confirm the current selection and details.",
    },
    {
      title: "The personal routine edit",
      slug: "personal-routine-edit",
      category: "Skin",
      description:
        "Begin with a conversation about your everyday favourites. Ask the boutique about the products and routines you want to explore, with details confirmed before purchase.",
      image: occasionPhoto("glam-tubes"),
      price: "Personal product enquiry",
      benefits: [
        "Share your preferences and questions",
        "Discover available product information",
        "Agree the details with the boutique",
      ],
      preparation:
        "Let the boutique know which products you already use and what information you would like to understand.",
    },
    {
      title: "The everyday colour set",
      slug: "everyday-colour-set",
      category: "Complexion",
      description:
        "Explore a considered selection of colour essentials. Ask about the individual products, shades and any available combinations from the boutique.",
      image: occasionPhoto("glam-set"),
      price: "Ask for current product and set pricing",
      benefits: [
        "Explore current colour essentials",
        "Ask what is included in any set",
        "Confirm shades and availability before ordering",
      ],
      preparation:
        "Sample imagery is inspiration. The boutique confirms the exact items, quantities and price before an order is agreed.",
    },
  ],
  galleryTitle: "Curated for expression",
  gallery: [
    {
      src: occasionPhoto("glam-complexion"),
      alt: "African woman with a considered complexion finish and elegant makeup",
      category: "Complexion",
    },
    {
      src: occasionPhoto("glam-colour"),
      alt: "African woman expressing her style with colourful eye makeup and lipstick",
      category: "Colour",
    },
    {
      src: occasionPhoto("glam-portrait"),
      alt: "African woman with natural Afro hair and a soft beauty look",
      category: "Skin",
    },
  ],
  featureTitle: "Beauty, with intention.",
  featureText:
    "A considered conversation about the products you choose and the way you make them your own.",
  featureItems: [
    "Your expression — Explore colour and finish around your own preferences.",
    "The details matter — Ask about ingredients, directions and the current selection.",
    "A personal edit — Confirm products, shades and availability with the boutique.",
  ],
  faqTitle: "A few things to know",
  faqs: [
    {
      question: "How do I enquire about a product?",
      answer:
        "Choose a product from the collection and send an enquiry. The boutique will confirm the current selection, available shades, exact products and price with you.",
    },
    {
      question: "Can I ask about shades and ingredients?",
      answer:
        "Yes. Ask for the current shade options, full ingredient information and product instructions before purchasing. Studio and screen lighting can affect how colours appear.",
    },
    {
      question: "How are delivery and returns arranged?",
      answer:
        "Ask the boutique to confirm delivery areas, charges, timing and the applicable returns terms before agreeing an order. Sending an enquiry does not create an order or take payment.",
    },
  ],
  contactTitle: "Let’s find your own expression.",
  contactText:
    "Ask about a product, a shade or something you would like to understand. The boutique will help you explore the details.",
  serviceAreas: ["Ask the boutique about collection and delivery arrangements"],
  socials: [],
  reviews: [],
};
websiteTemplates.push({
  id: "velora-cosmetics",
  name: "Cosmetics Boutique — Velora Beauty",
  category: "Beauty & Wellness",
  layout: "catalogue",
  kind: "website",
  sourceId: "velora-cosmetics",
  edition: "Beauty",
  sectionOrder: [
    "offerings",
    "gallery",
    "feature",
    "reviews",
    "about",
    "faq",
    "areas",
  ],
  document: cosmeticsDocument,
});

const ellieDocument: WebsiteDocument = {
  ...JSON.parse(JSON.stringify(bridalDocument)),
  brandName: "Ellie Ink",
  serviceAreas: [
    "Studio visits by appointment",
    "Guest locations confirmed on enquiry",
  ],
  eyebrow: "Contemporary tattoos. Personal stories.",
  headline: "Art that feels\nlike you.",
  intro:
    "Thoughtful tattoos for individual stories, every complexion and your own sense of self. Start with a conversation, and let’s explore your idea together.",
  ctaLabel: "Explore the possibilities",
  accent: "#702c3f",
  paper: "#fbf8f0",
  ink: "#48202b",
  heroImage: occasionPhoto("ink-portrait"),
  seoTitle: "Ellie Ink | Contemporary Tattoo Art & Consultations",
  seoDescription:
    "Explore personal tattoo art at Ellie Ink. Discover design consultations, browse inspiration, read aftercare guidance and enquire about studio or guest visits.",
  aboutTitle: "Your story. Our starting point.",
  aboutText:
    "Some ideas arrive fully formed. Others begin with a feeling, a memory or a tiny detail. We make room for both.\n\nOur approach starts with listening: your inspiration, your placement and what the piece means to you. We’ll talk through the creative direction and visit arrangements before a booking is confirmed.",
  offeringsTitle: "Made personal, from the first line.",
  offerings: [
    {
      title: "Custom tattoo design",
      slug: "custom-tattoo-design",
      description:
        "Bring your own story to a personal design conversation. Explore the scale, placement and creative direction of an original piece with your artist.",
      image: occasionPhoto("ink-lagos"),
      price: "Personal quote after consultation",
      duration: "Timing agreed with your artist",
      benefits: [
        "Time to share your story",
        "A discussion of scale and placement",
        "A clear creative next step",
      ],
      preparation:
        "Share your inspiration and any questions about the appointment. Your artist will confirm suitability and arrangements before booking.",
    },
    {
      title: "Fine-line ideas",
      slug: "fine-line-ideas",
      description:
        "Explore a quieter expression of personal art: small details, thoughtful linework and a design that belongs to you. Discuss the possibilities before deciding on a piece.",
      image: occasionPhoto("ink-detail"),
      price: "Ask for a personal quote",
      duration: "By appointment",
      benefits: [
        "A personal design discussion",
        "Placement and size planning",
        "Written care advice from your artist",
      ],
      preparation:
        "Tell your artist about your idea, preferred placement and any relevant concerns before the visit.",
    },
    {
      title: "Your first consultation",
      slug: "tattoo-consultation",
      description:
        "New to tattoos, or considering a new direction? Ask your questions, discuss your inspiration and understand the creative process before making a decision.",
      image: occasionPhoto("ink-expression"),
      price: "Enquire for consultation arrangements",
      duration: "Visit length confirmed on enquiry",
      benefits: [
        "Space for your questions",
        "A conversation about your ideas",
        "Clear next steps without pressure",
      ],
      preparation:
        "Bring your questions and inspiration. An enquiry does not confirm a tattoo appointment.",
    },
  ],
  galleryTitle: "A little self-expression.",
  gallery: [
    {
      src: occasionPhoto("ink-detail"),
      alt: "Tattoo detail on a man at a beach in Lagos",
      category: "Personal stories",
    },
    {
      src: occasionPhoto("ink-expression"),
      alt: "African woman with tattoos and textured hair in natural light",
      category: "Individual expression",
    },
    {
      src: occasionPhoto("ink-lagos"),
      alt: "Tattoo artist working with a client in a Lagos studio",
      category: "The creative process",
    },
    {
      src: occasionPhoto("ink-accra"),
      alt: "Profile of a tattooed African man in Accra",
      category: "Considered placement",
    },
    {
      src: occasionPhoto("ink-braids"),
      alt: "African woman with braids and tattoos in an outdoor portrait",
      category: "Your own perspective",
    },
  ],
  featureTitle: "From a little idea to a personal piece.",
  featureText:
    "A thoughtful process, shaped around your story. Design, suitability, pricing and availability are confirmed with your artist.",
  featureItems: [
    "Share the story and inspiration behind your idea.",
    "Discuss your design, placement and visit with your artist.",
    "Leave with personal care instructions and a way to ask follow-up questions.",
  ],
  faqTitle: "A little care, a clear next step.",
  faqs: [
    {
      question: "Where do I find my aftercare instructions?",
      answer:
        "Follow the written instructions your artist gives you for your own tattoo. Contact the studio if anything is unclear, rather than following unrelated advice online.",
    },
    {
      question: "Can I contact the artist after my visit?",
      answer:
        "Yes. Use the contact page to ask the studio about your own appointment or care instructions. Include your visit date so the team can find the right details.",
    },
    {
      question: "What if I have a medical concern?",
      answer:
        "This website does not provide medical advice. Seek advice from a qualified healthcare professional about medical concerns; urgent concerns need prompt local medical attention.",
    },
  ],
  contactTitle: "Let’s make something personal.",
  contactText:
    "Tell us about your idea, preferred placement and the visit you have in mind. The artist will confirm the next steps with you.",
  beauty: {
    ...JSON.parse(JSON.stringify(bridalDocument.beauty)),
    design: "tattoo",
    aboutImage: occasionPhoto("ink-expression"),
    philosophy: [
      "Your own story, always",
      "Space to ask questions",
      "A clear plan before every appointment",
    ],
    stylists: [],
    hours: [
      {
        day: "Studio & guest visits",
        hours: "By arrangement · enquire for current availability",
      },
    ],
    guestSpots: [
      {
        city: "Lagos",
        studio: "City studio visits",
        dates: "Dates and venue confirmed on enquiry",
        description:
          "An editable example of a guest-visit card. Ask about a possible Lagos appointment; the artist must confirm the venue, availability and arrangements before you make travel plans.",
        image: occasionPhoto("ink-lagos"),
      },
      {
        city: "Abuja",
        studio: "Guest artist enquiries",
        dates: "By arrangement · no visit announced",
        description:
          "Interested in a future guest visit? Share your city and design idea with the artist. This sample card does not announce a confirmed residency or appointment.",
        image: occasionPhoto("ink-accra"),
      },
      {
        city: "Port Harcourt",
        studio: "Creative guest sessions",
        dates: "Enquire about future visits",
        description:
          "A place to publish genuine guest-visit details when they are confirmed. For now, ask the artist about possible arrangements and wait for confirmation before booking travel.",
        image: occasionPhoto("ink-braids"),
      },
    ],
    pages: [
      {
        path: "",
        title: "Ellie Ink | Contemporary Tattoo Art & Consultations",
        description:
          "Explore personal tattoo art at Ellie Ink. Discover design consultations, browse inspiration, read aftercare guidance and enquire about studio or guest visits.",
      },
      {
        path: "about",
        title: "A Personal Approach to Tattoo Art | Ellie Ink",
        description:
          "Get to know Ellie Ink’s thoughtful approach to contemporary tattoo design, personal stories and clear conversations before every creative appointment.",
      },
      {
        path: "services",
        title: "Tattoo Designs & Creative Consultations | Ellie Ink",
        description:
          "Explore custom tattoo design, fine-line ideas and first consultations at Ellie Ink. Discuss your inspiration and request a personal quote from the artist.",
      },
      {
        path: "gallery",
        title: "Tattoo Art & Personal Expression Gallery | Ellie Ink",
        description:
          "Browse Ellie Ink’s visual inspiration for personal tattoo art, placement and self-expression, then start a conversation about a piece that feels like you.",
      },
      {
        path: "book",
        title: "Request a Tattoo Consultation | Ellie Ink",
        description:
          "Share your design idea, preferred placement and visit date with Ellie Ink. Your artist will confirm suitability, availability and arrangements with you.",
      },
      {
        path: "contact",
        title: "Contact Your Tattoo Artist | Ellie Ink",
        description:
          "Ask Ellie Ink about a design consultation, studio appointment or guest visit. Send your questions and inspiration directly to the artist through the contact form.",
      },
      {
        path: "aftercare",
        title: "Tattoo Aftercare & Follow-up Questions | Ellie Ink",
        description:
          "Find out how to follow your artist’s personal aftercare instructions, ask Ellie Ink a follow-up question and get appropriate help for medical concerns.",
      },
      {
        path: "guest-spots",
        title: "Guest Visits & Studio Enquiries | Ellie Ink",
        description:
          "Explore guest-visit enquiries at Ellie Ink. Check arrangements with the artist, ask about a location and confirm venue and dates before planning a visit.",
      },
    ],
  },
};
websiteTemplates.push({
  id: "ellie-ink",
  name: "Tattoo Artist — Ellie Ink",
  category: "Beauty & Wellness",
  layout: "editorial",
  kind: "website",
  sourceId: "ellie-ink",
  edition: "Editorial",
  sectionOrder: [
    "offerings",
    "about",
    "gallery",
    "reviews",
    "feature",
    "faq",
    "areas",
  ],
  document: ellieDocument,
});

const tressDocument: WebsiteDocument = {
  ...JSON.parse(JSON.stringify(fioraDocument)),
  brandName: "Éclat Tress",
  serviceAreas: [
    "Studio consultations by appointment",
    "Ask about your local fitting options",
  ],
  eyebrow: "Beautiful texture. Your own expression.",
  headline: "Unveil your\nultimate hair.",
  intro:
    "A personal approach to length, texture and a finish that feels entirely yours. Explore the possibilities with a thoughtful studio consultation.",
  ctaLabel: "Find your hair story",
  accent: "#172b4a",
  paper: "#ffffff",
  ink: "#14233b",
  heroImage: occasionPhoto("tress-hero"),
  seoTitle: "Éclat Tress | Personal Hair Extensions & Styling",
  seoDescription:
    "Discover considered hair extensions and personal styling at Éclat Tress. Explore fitting options, compare hair inspiration and request a studio consultation.",
  aboutTitle: "The art of feeling like yourself.",
  aboutText:
    "Great hair starts with understanding the person wearing it. Your everyday routine, the texture you love and the finish you imagine all have a place in the conversation.\n\nWe’ll explore fitting options, personal blending and care together, with a clear plan and quote before your next step.",
  offeringsTitle: "Designed around your hair.",
  offerings: fioraDocument.offerings.map((o, i) => ({
    ...o,
    image: occasionPhoto(
      ["tress-curls", "fiora-profile", "tress-hero", "tress-smile"][i],
    ),
  })),
  galleryTitle: "So many ways to be you.",
  gallery: [
    {
      src: occasionPhoto("tress-curls"),
      alt: "African woman with defined dark curls in natural light",
      category: "Soft definition",
    },
    {
      src: occasionPhoto("fiora-profile"),
      alt: "African woman with long sleek dark hair in profile",
      category: "Quiet length",
    },
    {
      src: occasionPhoto("tress-hero"),
      alt: "African woman with voluminous natural curls and a pink blouse",
      category: "Full expression",
    },
    {
      src: occasionPhoto("fiora-copper"),
      alt: "African woman with copper-toned hair in a studio portrait",
      category: "A warmer chapter",
    },
    {
      src: occasionPhoto("tress-smile"),
      alt: "Smiling African woman with natural textured hair outdoors",
      category: "Everyday joy",
    },
  ],
  featureTitle: "Personal from the very beginning.",
  featureText:
    "Thoughtful fitting, considered texture and a plan built around you. Every appointment starts with an honest conversation about your options.",
  contactTitle: "Your next chapter starts here.",
  beauty: {
    ...JSON.parse(JSON.stringify(fioraDocument.beauty)),
    design: "tress",
    aboutImage: occasionPhoto("fiora-profile"),
    comparison: {
      leftImage: occasionPhoto("fiora-profile"),
      rightImage: occasionPhoto("tress-curls"),
      leftLabel: "Sleek inspiration",
      rightLabel: "Texture inspiration",
      caption:
        "Slide to explore two different hair inspirations. These stock photographs show different people and styles, not before-and-after results. Ask the studio about options for your own hair.",
    },
    pages: fioraDocument.beauty!.pages.map((p) => ({
      ...p,
      title: p.title.replaceAll("Fiora Locks", "Éclat Tress"),
      description: p.description.replaceAll("Fiora Locks", "Éclat Tress"),
    })),
  },
};
tressDocument.beauty!.pages[0] = {
  path: "",
  title: tressDocument.seoTitle!,
  description: tressDocument.seoDescription!,
};
websiteTemplates.push({
  id: "eclat-tress",
  name: "Luxury Hair Studio — Éclat Tress",
  category: "Beauty & Wellness",
  layout: "editorial",
  kind: "website",
  sourceId: "eclat-tress",
  edition: "Editorial",
  sectionOrder: [
    "about",
    "offerings",
    "gallery",
    "reviews",
    "feature",
    "faq",
    "areas",
  ],
  document: tressDocument,
});


websiteTemplates.push({
  "id": "fleuri-locks",
  "name": "Hair Salon — Fleuri Locks",
  "category": "Beauty & Wellness",
  "layout": "editorial",
  "kind": "website",
  "sourceId": "fleuri-locks",
  "edition": "Editorial",
  "sectionOrder": [
    "about",
    "offerings",
    "gallery",
    "reviews",
    "feature",
    "faq",
    "areas"
  ],
  "document": {
    "version": 1,
    "brandName": "Fleuri Locks",
    "eyebrow": "Personal length. Considered texture.",
    "headline": "The art of subtle\ntransformation.",
    "intro": "A thoughtful approach to colour, cut and texture. Explore a personal finish with a studio that starts by listening.",
    "ctaLabel": "Find your perfect match",
    "accent": "#590c2b",
    "paper": "#edf3fc",
    "ink": "#322630",
    "heroImage": "/template-photos/african/fiora-smile.jpg",
    "aboutTitle": "Beauty in simplicity.",
    "aboutText": "Your hair tells its own story. We make space to understand what you love, what you want to change and how your hair fits into everyday life.\n\nFrom a conversation about texture to a thoughtful fitting plan, the process is personal. We’ll discuss the available options, maintenance and next steps before anything is agreed.",
    "offeringsTitle": "Find your perfect match",
    "offerings": [
      {
        "title": "Signature haircut",
        "slug": "signature-haircut",
        "description": "A personal cut conversation shaped around your hair, everyday routine and the finish you love.",
        "image": "/template-photos/african/fiora-profile.jpg",
        "price": "Personal quote after consultation",
        "duration": "Timing agreed at consultation",
        "benefits": [
          "Personal hair consultation",
          "A conversation about blending and placement",
          "An agreed maintenance plan"
        ],
        "preparation": "Tell your stylist about your current hair, existing extensions and any sensitivities before your visit."
      },
      {
        "title": "Considered colour",
        "slug": "considered-colour",
        "description": "Explore a shade that feels like you. Ask your stylist about available colour options, suitability and maintenance.",
        "image": "/template-photos/african/fiora-hero.jpg",
        "price": "Personal quote after consultation",
        "duration": "Timing agreed at consultation",
        "benefits": [
          "A discussion about the available fitting methods",
          "Colour and texture planning",
          "Clear aftercare and appointment advice"
        ],
        "preparation": "Share your inspiration and hair history so your stylist can discuss appropriate options with you."
      },
      {
        "title": "Texture & finish",
        "slug": "texture-finish",
        "description": "Talk about your natural texture, styling preferences and a considered finish for your next occasion.",
        "image": "/template-photos/african/fiora-copper.jpg",
        "price": "Enquire for current options",
        "duration": "Visit length confirmed on enquiry",
        "benefits": [
          "An occasion-led styling conversation",
          "A personal discussion about your finish",
          "Guidance on everyday handling"
        ],
        "preparation": "Let us know whether you already have a set, and tell us about the occasion you are styling for."
      }
    ],
    "galleryTitle": "A glimpse of your next chapter",
    "gallery": [
      {
        "src": "/template-photos/african/fiora-copper.jpg",
        "alt": "African woman with long copper-coloured hair in a studio portrait",
        "category": "Warm tones"
      },
      {
        "src": "/template-photos/african/fiora-profile.jpg",
        "alt": "African woman with long straight dark hair and a considered natural finish",
        "category": "Quiet definition"
      },
      {
        "src": "/template-photos/african/fiora-editorial.jpg",
        "alt": "African woman with long hair in an editorial studio portrait",
        "category": "Personal expression"
      },
      {
        "src": "/template-photos/african/fiora-smile.jpg",
        "alt": "Smiling African woman with long dark hair against a light background",
        "category": "Everyday ease"
      },
      {
        "src": "/template-photos/african/fiora-hero.jpg",
        "alt": "Close-up portrait showing an African woman’s sleek dark hair",
        "category": "Your own finish"
      }
    ],
    "featureTitle": "Considered colour. Personal texture.",
    "featureText": "Explore the possibilities together. Your shade, texture and fitting plan are confirmed with your stylist.",
    "featureItems": [
      "Share your inspiration, your routine and the finish you have in mind.",
      "Explore colour, texture and fitting options with your stylist.",
      "Agree a personal plan, with clear maintenance and care advice."
    ],
    "faqTitle": "Before your new chapter",
    "faqs": [
      {
        "question": "How do I choose a fitting method?",
        "answer": "Begin with a consultation. Your stylist will discuss your hair, preferences and routine before explaining the available methods, suitability and maintenance."
      },
      {
        "question": "Can I ask about a particular colour or texture?",
        "answer": "Yes. Share your inspiration when you enquire. Available options, a personal match and any colour work are confirmed with your stylist before a fitting is booked."
      },
      {
        "question": "How do I look after my extensions?",
        "answer": "Ask your stylist for care instructions for your chosen hair and fitting method. Your maintenance needs and return appointments are discussed as part of your personal plan."
      }
    ],
    "contactTitle": "Ready for your next chapter?",
    "contactText": "Tell us about the hair you’re dreaming of. Share your ideas, preferred date and the questions you would like to explore.",
    "logoUrl": "",
    "serviceAreas": [
      "Studio visits by appointment"
    ],
    "socials": [],
    "reviews": [],
    "seoTitle": "Hair Salon — Fleuri Locks | Personal beauty & inspiration",
    "seoDescription": "A thoughtful approach to colour, cut and texture. Explore a personal finish with a studio that starts by listening. Explore services and contact Fleuri Locks.",
    "beauty": {
      "version": 2,
      "design": "tress",
      "demoContent": true,
      "aboutImage": "/template-photos/african/fiora-editorial.jpg",
      "philosophy": [
        "A personal conversation before every plan",
        "Your texture, your colour, your routine",
        "A considered finish and clear care guidance"
      ],
      "stylists": [],
      "hours": [
        {
          "day": "Studio & fitting visits",
          "hours": "By appointment · ask for current availability"
        }
      ],
      "contact": {
        "phone": "",
        "email": "",
        "address": "",
        "whatsapp": "",
        "mapUrl": ""
      },
      "pages": [
        {
          "path": "",
          "title": "Personal beauty | Fleuri Locks",
          "description": "A thoughtful approach to colour, cut and texture. Explore a personal finish with a studio that starts by listening. Start a conversation with Fleuri Locks."
        },
        {
          "path": "about",
          "title": "Beauty in simplicity. | Fleuri Locks",
          "description": "A thoughtful approach to colour, cut and texture. Explore a personal finish with a studio that starts by listening. Start a conversation with Fleuri Locks."
        },
        {
          "path": "services",
          "title": "Find your perfect match | Fleuri Locks",
          "description": "A thoughtful approach to colour, cut and texture. Explore a personal finish with a studio that starts by listening. Start a conversation with Fleuri Locks."
        },
        {
          "path": "gallery",
          "title": "A glimpse of your next chapter | Fleuri Locks",
          "description": "A thoughtful approach to colour, cut and texture. Explore a personal finish with a studio that starts by listening. Start a conversation with Fleuri Locks."
        },
        {
          "path": "book",
          "title": "Request a studio visit | Fleuri Locks",
          "description": "A thoughtful approach to colour, cut and texture. Explore a personal finish with a studio that starts by listening. Start a conversation with Fleuri Locks."
        },
        {
          "path": "contact",
          "title": "Contact the studio | Fleuri Locks",
          "description": "A thoughtful approach to colour, cut and texture. Explore a personal finish with a studio that starts by listening. Start a conversation with Fleuri Locks."
        }
      ]
    }
  }
} as WebsiteTemplate);
websiteTemplates.push({
  "id": "nielle-beauty",
  "name": "Cosmetics Boutique — Nielle Beauty",
  "category": "Beauty & Wellness",
  "layout": "catalogue",
  "kind": "website",
  "sourceId": "nielle-beauty",
  "edition": "Editorial",
  "sectionOrder": [
    "about",
    "offerings",
    "gallery",
    "reviews",
    "feature",
    "faq",
    "areas"
  ],
  "document": {
    "version": 1,
    "brandName": "Nielle Beauty",
    "eyebrow": "Beauty, in your own expression",
    "headline": "A little colour.\nA lot of you.",
    "intro": "Explore everyday skin essentials, expressive colour and a finish that feels your own. Discover the edit and ask us about the details.",
    "ctaLabel": "Explore the collection",
    "accent": "#3f6554",
    "paper": "#fafbf8",
    "ink": "#263b32",
    "heroImage": "/template-photos/african/glam-colour.jpg",
    "aboutTitle": "Your own beauty comes first.",
    "aboutText": "We believe the most interesting beauty routine is your own. A familiar favourite, a new colour, a finish that feels right today.\n\nOur boutique is a place to explore, ask questions and make considered choices. Start with your preferences and discover the details of the products that catch your eye.",
    "offeringsTitle": "Discover your everyday edit",
    "offerings": [
      {
        "title": "The daily skin edit",
        "slug": "daily-skin-edit",
        "category": "Skin",
        "description": "Explore an everyday skincare selection and ask about the current products, ingredients and directions before choosing what belongs in your routine.",
        "image": "/template-photos/african/glam-skin.jpg",
        "price": "Enquire for current products and pricing",
        "benefits": [
          "Discover the available skincare edit",
          "Ask for ingredient and use information",
          "Confirm the products that suit your preferences"
        ],
        "preparation": "Check each product’s directions and ingredients. Ask the boutique about any sensitivities before buying."
      },
      {
        "title": "The soft-finish edit",
        "slug": "soft-finish-edit",
        "category": "Complexion",
        "description": "A starting point for exploring a personal complexion finish. Ask about the current shades, textures and products available from the boutique.",
        "image": "/template-photos/african/glam-powder.jpg",
        "price": "Ask about shades and current pricing",
        "benefits": [
          "Explore the available complexion products",
          "Discuss your preferred shade and finish",
          "Confirm the details before purchasing"
        ],
        "preparation": "Tell the boutique about the shade and finish you are looking for. Photograph colours can vary from the actual product."
      },
      {
        "title": "The colour-story lipstick",
        "slug": "colour-story-lipstick",
        "category": "Colour",
        "description": "Find a colour that feels like your own expression. Discover the available lipstick edit and enquire about shades, finishes and product details.",
        "image": "/template-photos/african/glam-lip.jpg",
        "price": "Enquire for available shades and prices",
        "benefits": [
          "Explore the current lipstick edit",
          "Ask about colour and finish options",
          "Confirm availability with the boutique"
        ],
        "preparation": "Ask about shade availability and ingredient information before agreeing an order."
      },
      {
        "title": "The expressive eye edit",
        "slug": "expressive-eye-edit",
        "category": "Colour",
        "description": "A little definition or a new colour story. Explore the eye-makeup selection and ask the boutique about the palettes and shades currently available.",
        "image": "/template-photos/african/glam-eyes.jpg",
        "price": "Enquire for current selection and pricing",
        "benefits": [
          "Discover the eye-makeup collection",
          "Explore the available colour stories",
          "Ask for product directions and details"
        ],
        "preparation": "Check the product instructions and intended use. Your boutique can confirm the current selection and details."
      },
      {
        "title": "The personal routine edit",
        "slug": "personal-routine-edit",
        "category": "Skin",
        "description": "Begin with a conversation about your everyday favourites. Ask the boutique about the products and routines you want to explore, with details confirmed before purchase.",
        "image": "/template-photos/african/glam-tubes.jpg",
        "price": "Personal product enquiry",
        "benefits": [
          "Share your preferences and questions",
          "Discover available product information",
          "Agree the details with the boutique"
        ],
        "preparation": "Let the boutique know which products you already use and what information you would like to understand."
      },
      {
        "title": "The everyday colour set",
        "slug": "everyday-colour-set",
        "category": "Complexion",
        "description": "Explore a considered selection of colour essentials. Ask about the individual products, shades and any available combinations from the boutique.",
        "image": "/template-photos/african/glam-set.jpg",
        "price": "Ask for current product and set pricing",
        "benefits": [
          "Explore current colour essentials",
          "Ask what is included in any set",
          "Confirm shades and availability before ordering"
        ],
        "preparation": "Sample imagery is inspiration. The boutique confirms the exact items, quantities and price before an order is agreed."
      }
    ],
    "galleryTitle": "Curated for expression",
    "gallery": [
      {
        "src": "/template-photos/african/glam-complexion.jpg",
        "alt": "African woman with a considered complexion finish and elegant makeup",
        "category": "Complexion"
      },
      {
        "src": "/template-photos/african/glam-colour.jpg",
        "alt": "African woman expressing her style with colourful eye makeup and lipstick",
        "category": "Colour"
      },
      {
        "src": "/template-photos/african/glam-portrait.jpg",
        "alt": "African woman with natural Afro hair and a soft beauty look",
        "category": "Skin"
      }
    ],
    "featureTitle": "A considered edit, a personal finish.",
    "featureText": "A considered conversation about the products you choose and the way you make them your own.",
    "featureItems": [
      "Your expression — Explore colour and finish around your own preferences.",
      "The details matter — Ask about ingredients, directions and the current selection.",
      "A personal edit — Confirm products, shades and availability with the boutique."
    ],
    "faqTitle": "A few things to know",
    "faqs": [
      {
        "question": "How do I enquire about a product?",
        "answer": "Choose a product from the collection and send an enquiry. The boutique will confirm the current selection, available shades, exact products and price with you."
      },
      {
        "question": "Can I ask about shades and ingredients?",
        "answer": "Yes. Ask for the current shade options, full ingredient information and product instructions before purchasing. Studio and screen lighting can affect how colours appear."
      },
      {
        "question": "How are delivery and returns arranged?",
        "answer": "Ask the boutique to confirm delivery areas, charges, timing and the applicable returns terms before agreeing an order. Sending an enquiry does not create an order or take payment."
      }
    ],
    "contactTitle": "Let’s find your own expression.",
    "contactText": "Ask about a product, a shade or something you would like to understand. The boutique will help you explore the details.",
    "logoUrl": "",
    "serviceAreas": [
      "Ask the boutique about collection and delivery arrangements"
    ],
    "socials": [],
    "reviews": [],
    "seoTitle": "Cosmetics Boutique — Nielle Beauty | Personal beauty & inspiration",
    "seoDescription": "Explore everyday skin essentials, expressive colour and a finish that feels your own. Discover the edit and ask us about the details. Explore services and contact Nielle Beauty.",
    "design": "cosmetics",
    "demoContent": true,
    "aboutImage": "/template-photos/african/glam-complexion.jpg"
  }
} as WebsiteTemplate);
websiteTemplates.push({
  "id": "vivante-studio",
  "name": "Beauty Studio — Vivante Hue",
  "category": "Beauty & Wellness",
  "layout": "editorial",
  "kind": "website",
  "sourceId": "vivante-studio",
  "edition": "Editorial",
  "sectionOrder": [
    "about",
    "offerings",
    "gallery",
    "reviews",
    "feature",
    "faq",
    "areas"
  ],
  "document": {
    "version": 1,
    "brandName": "Vivante Hue",
    "eyebrow": "Your beauty, in full colour",
    "headline": "Your true colours,\nmagnified.",
    "intro": "A little colour, a fresh perspective and a personal approach to beauty. Bring your own ideas; we’ll explore the possibilities together.",
    "ctaLabel": "Explore our services",
    "accent": "#74450f",
    "paper": "#f1f0ea",
    "ink": "#50340f",
    "heroImage": "/template-photos/african/glam-portrait.jpg",
    "aboutTitle": "The studio of self-expression.",
    "aboutText": "Your own style deserves a little space. We listen to your ideas, talk about your routine and explore a finish that makes you feel at home in yourself.\n\nAsk about our available services, timing and a personal quote before your visit is confirmed.",
    "offeringsTitle": "Explore our artistry",
    "offerings": [
      {
        "title": "Nail artistry",
        "slug": "nail-artistry",
        "description": "Explore nail shape, finish and your own colour story with a personal studio conversation.",
        "image": "/template-photos/african/nail-pink.jpg",
        "price": "Personal quote on enquiry",
        "duration": "Confirmed at consultation",
        "benefits": [
          "Personal consultation",
          "A clear plan and quote",
          "Care advice for your chosen service"
        ],
        "preparation": "Share your ideas, routine and any sensitivities before your visit."
      },
      {
        "title": "Personal hair styling",
        "slug": "hair-styling",
        "description": "Discuss the occasion, your texture and a styling direction that belongs to you.",
        "image": "/template-photos/african/nail-detail.jpg",
        "price": "Personal quote on enquiry",
        "duration": "Confirmed at consultation",
        "benefits": [
          "Personal consultation",
          "A clear plan and quote",
          "Care advice for your chosen service"
        ],
        "preparation": "Share your ideas, routine and any sensitivities before your visit."
      },
      {
        "title": "Colour consultation",
        "slug": "colour-consultation",
        "description": "Bring your inspiration and explore a personal palette, available services and your next step.",
        "image": "/template-photos/african/nail-portrait.jpg",
        "price": "Personal quote on enquiry",
        "duration": "Confirmed at consultation",
        "benefits": [
          "Personal consultation",
          "A clear plan and quote",
          "Care advice for your chosen service"
        ],
        "preparation": "Share your ideas, routine and any sensitivities before your visit."
      }
    ],
    "galleryTitle": "The canvas collection",
    "gallery": [
      {
        "src": "/template-photos/african/glam-portrait.jpg",
        "alt": "African woman with natural textured hair in a beauty portrait",
        "category": "Personal expression"
      },
      {
        "src": "/template-photos/african/nail-pink.jpg",
        "alt": "Dark-skinned hand with softly coloured pink nail art",
        "category": "Colour stories"
      },
      {
        "src": "/template-photos/african/nail-detail.jpg",
        "alt": "African model’s hand showing a polished metallic manicure",
        "category": "A little shine"
      },
      {
        "src": "/template-photos/african/nail-portrait.jpg",
        "alt": "African woman in a white headscarf showing her expressive manicure",
        "category": "Personal expression"
      },
      {
        "src": "/template-photos/african/nail-care.jpg",
        "alt": "A nail artist carefully shaping a dark-skinned client’s nails",
        "category": "The craft"
      }
    ],
    "featureTitle": "Ready for your next expression?",
    "featureText": "Bring an idea. Find your finish. Make it your own.",
    "featureItems": [
      "Show us what caught your eye.",
      "Agree your shape, finish and design with your artist.",
      "Leave with personal care guidance for your new set."
    ],
    "faqTitle": "Before you take a seat",
    "faqs": [
      {
        "question": "Can I bring my own inspiration?",
        "answer": "Absolutely. Share a few ideas when you enquire so your artist can discuss the design, appointment time and quote with you."
      },
      {
        "question": "Do I need to remove my current set?",
        "answer": "Tell us what is currently on your nails. The studio will advise on removal or preparation and confirm any additional time or cost before you book."
      },
      {
        "question": "Is my appointment confirmed when I send a request?",
        "answer": "Sending a request starts a conversation. The studio confirms availability, your chosen service and any booking arrangements separately."
      }
    ],
    "contactTitle": "Your next set starts here.",
    "contactText": "Tell us what you’re dreaming of. Share your preferred date and service, and the studio will get back to you with the details.",
    "logoUrl": "",
    "serviceAreas": [
      "Studio visits by appointment"
    ],
    "socials": [],
    "reviews": [],
    "seoTitle": "Beauty Studio — Vivante Hue | Personal beauty & inspiration",
    "seoDescription": "A little colour, a fresh perspective and a personal approach to beauty. Bring your own ideas; we’ll explore the possibilities together. Explore services and contact Vivante Hue.",
    "beauty": {
      "version": 2,
      "design": "nail",
      "demoContent": true,
      "aboutImage": "/template-photos/african/glam-complexion.jpg",
      "philosophy": [
        "Thoughtful prep, expressive finish",
        "Your ideas, made personal",
        "A little everyday art"
      ],
      "stylists": [],
      "hours": [
        {
          "day": "Studio visits",
          "hours": "By appointment · ask for current opening hours"
        }
      ],
      "contact": {
        "phone": "",
        "email": "",
        "address": "",
        "whatsapp": "",
        "mapUrl": ""
      },
      "pages": [
        {
          "path": "",
          "title": "Personal beauty | Vivante Hue",
          "description": "A little colour, a fresh perspective and a personal approach to beauty. Bring your own ideas; we’ll explore the possibilities together. Start a conversation with Vivante Hue."
        },
        {
          "path": "about",
          "title": "The studio of self-expression. | Vivante Hue",
          "description": "A little colour, a fresh perspective and a personal approach to beauty. Bring your own ideas; we’ll explore the possibilities together. Start a conversation with Vivante Hue."
        },
        {
          "path": "services",
          "title": "Explore our artistry | Vivante Hue",
          "description": "A little colour, a fresh perspective and a personal approach to beauty. Bring your own ideas; we’ll explore the possibilities together. Start a conversation with Vivante Hue."
        },
        {
          "path": "gallery",
          "title": "The canvas collection | Vivante Hue",
          "description": "A little colour, a fresh perspective and a personal approach to beauty. Bring your own ideas; we’ll explore the possibilities together. Start a conversation with Vivante Hue."
        },
        {
          "path": "book",
          "title": "Request a studio visit | Vivante Hue",
          "description": "A little colour, a fresh perspective and a personal approach to beauty. Bring your own ideas; we’ll explore the possibilities together. Start a conversation with Vivante Hue."
        },
        {
          "path": "contact",
          "title": "Contact the studio | Vivante Hue",
          "description": "A little colour, a fresh perspective and a personal approach to beauty. Bring your own ideas; we’ll explore the possibilities together. Start a conversation with Vivante Hue."
        }
      ]
    }
  }
} as WebsiteTemplate);

websiteTemplates.push({
  "id": "lumi-atelier",
  "name": "Hair Salon — Lumi Atelier",
  "category": "Beauty & Wellness",
  "layout": "editorial",
  "kind": "website",
  "sourceId": "lumi-atelier",
  "edition": "Editorial",
  "sectionOrder": [
    "about",
    "offerings",
    "gallery",
    "reviews",
    "feature",
    "faq",
    "areas"
  ],
  "document": {
    "version": 1,
    "brandName": "Lumi Atelier",
    "eyebrow": "A fresh perspective on your hair",
    "headline": "Crafting\nunique styles.",
    "intro": "A considered cut, a personal colour and a finish that belongs to you. Start with your own ideas and explore your next hair story.",
    "ctaLabel": "Find your perfect match",
    "accent": "#655849",
    "paper": "#faf9f6",
    "ink": "#292725",
    "heroImage": "/template-photos/african/tress-smile.jpg",
    "aboutTitle": "Your hair. Your point of view.",
    "aboutText": "Your hair tells its own story. We make space to understand what you love, what you want to change and how your hair fits into everyday life.\n\nFrom a conversation about texture to a thoughtful fitting plan, the process is personal. We’ll discuss the available options, maintenance and next steps before anything is agreed.",
    "offeringsTitle": "A personal approach to style",
    "offerings": [
      {
        "title": "Personal haircuts",
        "slug": "personal-haircuts",
        "description": "A personal cut conversation shaped around your hair, everyday routine and the finish you love.",
        "image": "/template-photos/african/fiora-profile.jpg",
        "price": "Personal quote after consultation",
        "duration": "Timing agreed at consultation",
        "benefits": [
          "A personal consultation",
          "A clear quote and agreed plan",
          "Care advice for your own hair"
        ],
        "preparation": "Share your hair history, routine and inspiration before your visit."
      },
      {
        "title": "Colour conversations",
        "slug": "colour-conversations",
        "description": "Explore a shade that feels like you. Ask your stylist about available colour options, suitability and maintenance.",
        "image": "/template-photos/african/fiora-hero.jpg",
        "price": "Personal quote after consultation",
        "duration": "Timing agreed at consultation",
        "benefits": [
          "A personal consultation",
          "A clear quote and agreed plan",
          "Care advice for your own hair"
        ],
        "preparation": "Share your hair history, routine and inspiration before your visit."
      },
      {
        "title": "Blowouts & finishing",
        "slug": "blowouts-finishing",
        "description": "Talk about your natural texture, styling preferences and a considered finish for your next occasion.",
        "image": "/template-photos/african/fiora-copper.jpg",
        "price": "Enquire for current options",
        "duration": "Visit length confirmed on enquiry",
        "benefits": [
          "A personal consultation",
          "A clear quote and agreed plan",
          "Care advice for your own hair"
        ],
        "preparation": "Share your hair history, routine and inspiration before your visit."
      }
    ],
    "galleryTitle": "A glimpse of your next chapter",
    "gallery": [
      {
        "src": "/template-photos/african/fiora-copper.jpg",
        "alt": "African woman with long copper-coloured hair in a studio portrait",
        "category": "Warm tones"
      },
      {
        "src": "/template-photos/african/fiora-profile.jpg",
        "alt": "African woman with long straight dark hair and a considered natural finish",
        "category": "Quiet definition"
      },
      {
        "src": "/template-photos/african/fiora-editorial.jpg",
        "alt": "African woman with long hair in an editorial studio portrait",
        "category": "Personal expression"
      },
      {
        "src": "/template-photos/african/fiora-smile.jpg",
        "alt": "Smiling African woman with long dark hair against a light background",
        "category": "Everyday ease"
      },
      {
        "src": "/template-photos/african/fiora-hero.jpg",
        "alt": "Close-up portrait showing an African woman’s sleek dark hair",
        "category": "Your own finish"
      }
    ],
    "featureTitle": "Considered colour. Personal texture.",
    "featureText": "Explore the possibilities together. Your shade, texture and fitting plan are confirmed with your stylist.",
    "featureItems": [
      "Share your inspiration, your routine and the finish you have in mind.",
      "Explore colour, texture and fitting options with your stylist.",
      "Agree a personal plan, with clear maintenance and care advice."
    ],
    "faqTitle": "Before your new chapter",
    "faqs": [
      {
        "question": "How do I choose a fitting method?",
        "answer": "Begin with a consultation. Your stylist will discuss your hair, preferences and routine before explaining the available methods, suitability and maintenance."
      },
      {
        "question": "Can I ask about a particular colour or texture?",
        "answer": "Yes. Share your inspiration when you enquire. Available options, a personal match and any colour work are confirmed with your stylist before a fitting is booked."
      },
      {
        "question": "How do I look after my extensions?",
        "answer": "Ask your stylist for care instructions for your chosen hair and fitting method. Your maintenance needs and return appointments are discussed as part of your personal plan."
      }
    ],
    "contactTitle": "Ready for your next chapter?",
    "contactText": "Tell us about the hair you’re dreaming of. Share your ideas, preferred date and the questions you would like to explore.",
    "logoUrl": "",
    "serviceAreas": [
      "Studio visits by appointment"
    ],
    "socials": [],
    "reviews": [],
    "seoTitle": "Lumi Atelier | Personal Haircuts, Colour & Styling",
    "seoDescription": "Discover personal haircuts, colour consultations and styling at Lumi Atelier. Explore the studio, browse hair inspiration and request your next visit.",
    "beauty": {
      "version": 2,
      "design": "tress",
      "demoContent": true,
      "aboutImage": "/template-photos/african/fiora-editorial.jpg",
      "philosophy": [
        "A personal conversation before every plan",
        "Your texture, your colour, your routine",
        "A considered finish and clear care guidance"
      ],
      "stylists": [],
      "hours": [
        {
          "day": "Studio & fitting visits",
          "hours": "By appointment · ask for current availability"
        }
      ],
      "contact": {
        "phone": "",
        "email": "",
        "address": "",
        "whatsapp": "",
        "mapUrl": ""
      },
      "pages": [{"path": "", "title": "Personal haircuts & styling | Lumi Atelier", "description": "Explore personal haircuts & styling at Lumi Atelier. Discover a personal approach to haircuts, colour and styling, and start a conversation with the studio."}, {"path": "about", "title": "Our studio & approach | Lumi Atelier", "description": "Explore our studio & approach at Lumi Atelier. Discover a personal approach to haircuts, colour and styling, and start a conversation with the studio."}, {"path": "services", "title": "Haircuts colour & finishing | Lumi Atelier", "description": "Explore haircuts colour & finishing at Lumi Atelier. Discover a personal approach to haircuts, colour and styling, and start a conversation with the studio."}, {"path": "gallery", "title": "Hair inspiration gallery | Lumi Atelier", "description": "Explore hair inspiration gallery at Lumi Atelier. Discover a personal approach to haircuts, colour and styling, and start a conversation with the studio."}, {"path": "book", "title": "Request your salon visit | Lumi Atelier", "description": "Explore request your salon visit at Lumi Atelier. Discover a personal approach to haircuts, colour and styling, and start a conversation with the studio."}, {"path": "contact", "title": "Contact the studio | Lumi Atelier", "description": "Explore contact the studio at Lumi Atelier. Discover a personal approach to haircuts, colour and styling, and start a conversation with the studio."}]
    }
  }
} as WebsiteTemplate);

// Nacre is an original JKTL multi-page adaptation of the supplied medical-spa recording.
const medicalDocument: WebsiteDocument = JSON.parse(JSON.stringify(spaDocument));
Object.assign(medicalDocument, {
  design: "medical", demoContent: true, brandName: "Nacre Aesthetics",
  eyebrow: "A considered approach to feeling like yourself.",
  headline: "Still you.\nJust more radiant.",
  intro: "Thoughtful skin consultations and personal treatment plans. A quieter space to explore what feels right for you, at every stage of life.",
  ctaLabel: "Request a consultation", accent: "#392820", paper: "#f5f0e8", ink: "#29231e",
  heroImage: "/template-photos/african/spa-mask.jpg",
  aboutTitle: "Care that starts with a conversation.",
  aboutText: "Your goals, your comfort and your questions come first. We take time to understand what matters to you, explain the available options and agree a plan together. Decisions about treatment follow an individual consultation, with clear costs and aftercare discussed before you choose.",
  offeringsTitle: "Small steps. A personal approach.",
  offerings: [
    { title: "Skin consultation", slug: "skin-consultation", description: "A personal conversation about your skin, routine and goals, with time for questions before deciding on your next step.", image: "/template-photos/african/doctor-team.jpg", benefits: ["Discuss your priorities", "Explore suitable options", "Agree your next step"] },
    { title: "Skin renewal", slug: "skin-renewal", description: "Explore professional skin-care options with a practitioner. Suitability, treatment choices and expected recovery are discussed in your consultation.", image: "/template-photos/african/spa-mask.jpg", benefits: ["Individual suitability review", "Clear treatment information", "Personal care guidance"] },
    { title: "Ongoing skin care", slug: "ongoing-skin-care", description: "Build a considered routine around your skin and everyday life. Review your plan with your practitioner as your needs change.", image: "/template-photos/african/spa-care.jpg", benefits: ["Review your routine", "Understand aftercare", "Discuss follow-up support"] }
  ],
  galleryTitle: "A little room to pause.",
  gallery: [
    { src: "/template-photos/african/spa-mask.jpg", alt: "African woman enjoying a quiet skin-care ritual" },
    { src: "/template-photos/african/portrait-elder.jpg", alt: "Portrait of an African man in traditional attire" },
    { src: "/template-photos/african/doctor-team.jpg", alt: "African healthcare professionals in conversation" }
  ],
  featureTitle: "A clear path, from hello to follow-up.",
  featureText: "Start with a conversation. Understand your options. Make a decision in your own time.",
  featureItems: ["Tell us about your goals and ask your questions.", "Review a personal plan, costs and suitability with your practitioner.", "Discuss your treatment, aftercare and any follow-up together."],
  faqTitle: "A few things you might be wondering.",
  faqs: [
    { question: "Where should I start?", answer: "Start with a consultation. Share your goals and questions so your practitioner can explain the options and whether any treatment is suitable for you." },
    { question: "Do I need to choose a treatment before booking?", answer: "No. You can request a consultation to discuss your skin and explore your options before making a treatment decision." },
    { question: "How much will a treatment cost?", answer: "Ask the clinic for its current consultation fee and a personal quote. The treatment plan, costs and any follow-up should be explained before you agree to proceed." },
    { question: "Does sending a request confirm my appointment?", answer: "No. A request starts the conversation. The clinic will confirm availability, arrangements and your appointment separately." }
  ],
  contactTitle: "Your first visit is simply a conversation.",
  contactText: "Tell us what you would like to explore and when you would like to visit. We will discuss availability and the next step with you.",
  serviceAreas: [], reviews: [], socials: [], logoUrl: "",
  seoTitle: "Nacre Aesthetics | Personal Skin Consultations",
  seoDescription: "Explore personal skin consultations, considered skin renewal and ongoing care at Nacre Aesthetics. Discover our approach and request a consultation."
});
medicalDocument.beauty = { ...medicalDocument.beauty!, design: "spa", demoContent: true,
  aboutImage: "/template-photos/african/doctor-team.jpg", stylists: [],
  philosophy: ["Your questions come first", "A plan around you", "Clear choices and aftercare"],
  hours: [{ day: "Consultations", hours: "By appointment · contact the clinic for availability" }],
  contact: { phone: "", email: "", address: "", whatsapp: "", mapUrl: "" },
  pages: [
    ["", "Personal skin consultations", medicalDocument.intro],
    ["about", "Our approach to personal care", medicalDocument.aboutText],
    ["services", "Explore our skin-care services", "Explore skin consultations, skin renewal and ongoing care. Speak with a practitioner about suitability and a plan that reflects your goals."],
    ["gallery", "A space for considered care", "Explore our approach to considered skin care and personal conversations. These editorial photographs illustrate the template, not patient results."],
    ["book", "Request a skin consultation", medicalDocument.contactText],
    ["contact", "Contact the clinic", "Ask about a personal skin consultation, availability and your next step. Use the clinic contact details or send a general enquiry to the team."]
  ].map(([path, title, description]) => ({ path, title: title + " | Nacre Aesthetics", description }))
};
websiteTemplates.unshift({ id: "nacre-aesthetics", name: "Medical Spa — Nacre", category: "Beauty & Aesthetics", kind: "website", sourceId: "nacre-aesthetics", layout: "wellness", sectionOrder: ["offerings", "about", "feature", "gallery", "faq"], document: medicalDocument });

// Two additional owner-supplied screen recordings: distinct layouts, same safe CMS.
for (const variant of ["forest", "cinematic"] as const) {
  const cinematic = variant === "cinematic";
  const brand = cinematic ? "Luneform Aesthetics" : "Lumivie Skin";
  const id = cinematic ? "luneform-aesthetics" : "lumivie-skin";
  const doc = JSON.parse(JSON.stringify(medicalDocument)) as WebsiteDocument;
  Object.assign(doc, {
    medicalVariant: variant, brandName: brand,
    eyebrow: cinematic ? "Personal aesthetics. A considered next chapter." : "Your skin. Your pace. Your plan.",
    headline: cinematic ? "More confidence.\nStill completely you." : "Good skin begins\nwith a conversation.",
    intro: cinematic ? "A personal approach to skin and confidence. Explore your options, make space for your questions and choose your next step in your own time." : "Explore skin care that puts your questions first. Clear conversations, individual choices and a plan that fits around you.",
    heroImage: cinematic ? "/template-photos/african/glam-hero.jpg" : "/template-photos/african/spa-care.jpg",
    paper: cinematic ? "#f8f5ef" : "#eee9d8", ink: cinematic ? "#30241e" : "#192f25", accent: cinematic ? "#6b3b2a" : "#203c2c",
    aboutTitle: cinematic ? "A personal touch. An informed choice." : "Carefully considered. Always personal.",
    aboutText: cinematic ? "We believe a good care experience begins with listening. Share what matters to you, understand the available choices and agree your next step with a practitioner. Your plan and its costs are discussed before you make a decision." : "Your first conversation is about you. We make room for your questions, explain suitable options and discuss practical next steps. From your first enquiry to any follow-up, you should understand your plan and feel comfortable asking for more information.",
    offeringsTitle: cinematic ? "Find your own kind of confidence." : "Explore what feels right for your skin.",
    featureTitle: cinematic ? "It starts with a real conversation." : "A clear plan. Every step explained.",
    featureText: "A conversation, a considered plan and care that moves at your pace. Ask about suitability, current fees and follow-up before deciding.",
    featureItems: ["Start with a conversation about your goals and questions.", "Map out suitable options and agree a clear plan and quote.", "Choose whether to proceed, in your own time.", "Review aftercare and discuss the right follow-up for you."],
    contactTitle: cinematic ? "Your next chapter starts with hello." : "Let’s talk about your skin.",
    contactText: "Ask about a consultation, suitable services or a future visit. The team will confirm appointment availability and arrangements with you.",
    seoTitle: brand + " | Personal Skin & Aesthetic Consultations",
    seoDescription: "Discover personal skin consultations and considered care at " + brand + ". Explore services, understand our approach and request a consultation."
  });
  doc.offerings = cinematic ? [
    { title: "Your first consultation", slug: "first-consultation", description: "A personal conversation about your goals and the questions you want to explore before deciding on a treatment.", image: "/template-photos/african/doctor-team.jpg", benefits: ["Share your priorities", "Explore suitable options", "Understand your next step"] },
    { title: "Skin texture & tone", slug: "skin-texture-tone", description: "Discuss your skin texture, tone and routine with a practitioner. Explore which care options may suit your individual needs.", image: "/template-photos/african/spa-mask.jpg", benefits: ["A personal skin discussion", "Clear information about options", "Guidance before you choose"] },
    { title: "Long-term skin care", slug: "long-term-skin-care", description: "Take a considered approach to your skin over time. Review your routine and discuss follow-up with the team.", image: "/template-photos/african/glam-hero.jpg", benefits: ["Understand your routine", "Discuss aftercare", "Review your plan together"] }
  ] : [
    { title: "Skin health consultation", slug: "skin-health", description: "Start with a conversation about your skin, routine and priorities. Explore suitable next steps with your practitioner.", image: "/template-photos/african/doctor-team.jpg", benefits: ["Time for your questions", "Your routine reviewed", "An agreed next step"] },
    { title: "Fine lines & skin changes", slug: "skin-changes", description: "Discuss the skin changes you have noticed and learn about available options, their suitability and what to expect.", image: "/template-photos/african/spa-mask.jpg", benefits: ["Understand available options", "Discuss suitability and recovery", "Receive a personal quote"] },
    { title: "Personal care planning", slug: "personal-care-planning", description: "Explore a thoughtful care plan that considers your goals, preferences and everyday life, with no need to rush your decision.", image: "/template-photos/african/spa-care.jpg", benefits: ["A plan around your goals", "Costs explained clearly", "Follow-up discussed together"] }
  ];
  doc.gallery = [{ src: doc.heroImage, alt: "African woman in an editorial skin and beauty portrait" }, { src: "/template-photos/african/doctor-team.jpg", alt: "African healthcare professionals in conversation" }, { src: "/template-photos/african/spa-mask.jpg", alt: "African woman during a skin-care ritual" }, { src: "/template-photos/african/spa-care.jpg", alt: "African woman taking a moment for skin care" }];
  doc.beauty!.pages = doc.beauty!.pages.map(page => ({ ...page, title: page.title.replaceAll("Nacre Aesthetics", brand), description: page.description.replaceAll("Nacre Aesthetics", brand) }));
  doc.beauty!.philosophy = ["A conversation first", "Clear choices and costs", "Care at your own pace"];
  websiteTemplates.unshift({ id, name: cinematic ? "Aesthetic Clinic — Luneform" : "Medical Spa — Lumivie", category: "Beauty & Aesthetics", kind: "website", sourceId: id, layout: "wellness", sectionOrder: ["offerings", "about", "feature", "gallery", "faq"], document: doc });
}

// Coffee-shop reference supplied by the owner: original content and locally served assets.
websiteTemplates.unshift({
  id: "kora-coffee", name: "Coffee Shop Landing Page — Kora", category: "Food & Hospitality",
  kind: "landing", sourceId: "kora-coffee", layout: "hospitality",
  sectionOrder: ["offerings", "about", "feature", "gallery", "faq"],
  document: {
    version: 1, design: "coffee", demoContent: true,
    brandName: "Kora Coffee", eyebrow: "GOOD COFFEE. GOOD COMPANY.",
    headline: "Coffee.\nA little more life.",
    intro: "For slow mornings, bright ideas and one more conversation. Find your favourite cup and make a little room for the good stuff.",
    ctaLabel: "Explore the menu", accent: "#ffca18", paper: "#f6f0e3", ink: "#3b201a",
    heroImage: "/template-photos/coffee/house-latte.jpg",
    aboutImage: "/template-photos/african/chef.jpg",
    aboutTitle: "Made with care.\nShared with everyone.",
    aboutText: "Coffee is our reason to slow down and bring people together. At Kora Coffee, we make space for a familiar favourite, a different flavour and a conversation that lasts a little longer. Ask us about the beans, the brew or what to try next. There is always something to talk about over a cup.",
    offeringsTitle: "Find your flavour.",
    offerings: [
      { title: "House latte", slug: "house-latte", category: "Hot drinks", description: "Espresso meets silky milk and a little latte art. An easy favourite for your everyday coffee moment.", image: "/template-photos/coffee/house-latte.jpg", benefits: ["Espresso and steamed milk", "A smooth, comforting cup", "Ask about milk options"], preparation: "Ask the team about current ingredients, allergens, sizes and prices before ordering." },
      { title: "Flat white", slug: "flat-white", category: "Hot drinks", description: "A coffee-forward cup finished with finely textured milk. For mornings that call for something a little bolder.", image: "/template-photos/coffee/coffee-moments.jpg", benefits: ["Coffee-forward flavour", "Finely textured milk", "Made to enjoy slowly"], preparation: "Ask the team about current ingredients, allergens, sizes and prices before ordering." },
      { title: "Iced latte", slug: "iced-latte", category: "Iced drinks", description: "Coffee, milk and plenty of ice. A refreshing way to make your afternoon feel like a well-earned break.", image: "/template-photos/coffee/iced-latte.jpg", benefits: ["Served over ice", "A refreshing coffee break", "Ask about milk options"], preparation: "Ask the team about current ingredients, allergens, sizes and prices before ordering." },
      { title: "House blend beans", slug: "house-blend-beans", category: "Beans", description: "Take your coffee ritual home. Talk to us about the current beans, roast profile and the grind that suits your brewing setup.", image: "/template-photos/coffee/roasted-beans.jpg", benefits: ["For your home coffee ritual", "Ask about the current roast", "Discuss the right grind"], preparation: "The team will confirm the available roast, pack size, grind and price with you." },
      { title: "Coffee for company", slug: "coffee-for-company", category: "Hot drinks", description: "Good conversations deserve good coffee. Get in touch to arrange drinks for a small gathering or a team catch-up.", image: "/template-photos/coffee/coffee-moments.jpg", benefits: ["A cup for the whole table", "Discuss your gathering", "Arrangements confirmed by the team"], preparation: "Send an enquiry with your group size and preferred date. Availability, prices and arrangements are confirmed separately." }
    ],
    galleryTitle: "Life around the cup.",
    gallery: [
      { src: "/template-photos/coffee/coffee-moments.jpg", alt: "Latte art in ceramic cups beside green plants" },
      { src: "/template-photos/coffee/iced-latte.jpg", alt: "Iced coffee with milk swirling through a tall glass" },
      { src: "/template-photos/coffee/roasting.jpg", alt: "Coffee beans inside a roasting machine" },
      { src: "/template-photos/african/chef.jpg", alt: "African chefs preparing food together in a professional kitchen" },
      { src: "/template-photos/coffee/house-latte.jpg", alt: "A freshly prepared latte in a black ceramic cup" },
      { src: "/template-photos/coffee/roasted-beans.jpg", alt: "A close view of roasted coffee beans" }
    ],
    featureTitle: "Good beans.\nA little craft.\nYour kind of cup.",
    featureText: "A great coffee moment comes from the details. Explore the beans, find a brew you enjoy and make the ritual your own.",
    featureItems: ["Start with the beans. Ask about the current roast and the flavours to look for.", "Find your brew. Talk to the team about hot, iced and milk options.", "Make it your moment. Sit back, catch up or take a little coffee joy with you."],
    faqTitle: "Curious? We like that.",
    faqs: [
      { question: "How do I place an order?", answer: "Explore the menu and send an enquiry about the drinks or beans you would like. The team will confirm current availability, prices and collection or delivery arrangements directly. Sending an enquiry does not take payment or confirm an order." },
      { question: "Can I ask about milk choices or allergens?", answer: "Yes. Include any ingredient or allergen questions in your enquiry. The team will confirm the current options and preparation arrangements before you order." },
      { question: "Can I buy beans for home?", answer: "Ask about the current beans, pack sizes and grind options. Tell us how you brew at home so the team can help you choose." },
      { question: "Can you help with coffee for a group?", answer: "Send your preferred date, group size and what you have in mind. The team will discuss availability and provide the details before you decide." }
    ],
    contactTitle: "Let's talk coffee.",
    contactText: "Ask about the menu, a bag of beans or coffee for your next gathering. Share what you have in mind and the team will confirm the details with you.",
    seoTitle: "Kora Coffee | Coffee, Beans & Good Company",
    seoDescription: "Explore the Kora Coffee menu, from house lattes and iced coffee to beans for home. Meet our approach to coffee and get in touch about your next cup."
  }
});

// Finished starter copy for the original industry designs and their editions.
// Only defaults change here; saved customer documents are never rewritten.
const starterGuides: Record<string, { title: string; text: string; faqs: [string, string][] }> = {
  "hair-salon": { title: "Your next look starts with a conversation.", text: "Tell us about your hair, your routine and the look you have in mind. Discuss the service, timing and price with your stylist before confirming your visit.", faqs: [["How do I choose the right salon service?", "Share your hair history, current routine and the result you would like to explore. A consultation helps the stylist explain suitable options, preparation and the time involved."], ["Is my appointment confirmed when I enquire?", "An enquiry starts a conversation. The salon confirms availability, the service, current price and booking arrangements separately before your visit."]] },
  "law-firm": { title: "From your first question to a clear next step.", text: "Explain the matter you need help with, share the relevant documents and discuss your options. Scope, professional fees and engagement arrangements are agreed before work begins.", faqs: [["What should I bring to a first legal consultation?", "Bring the contracts, correspondence, dates and other documents connected to your matter. A short summary of your priorities helps us understand what you need."], ["Does sending an enquiry appoint you as my lawyer?", "No. We first review your enquiry and confirm whether we can assist. Any engagement, scope and fees must be agreed separately. Do not rely on a website enquiry for an urgent deadline."]] },
  church: { title: "Make yourself at home, one visit at a time.", text: "Ask about our next gathering, explore the community and find a way to get involved that suits your season of life. You do not need to have every question answered before your first visit.", faqs: [["Can I visit if this is my first time?", "Yes. Contact us for the current gathering time, location and what to expect. Let us know if you would appreciate help planning your visit."], ["How do I find out about groups or family activities?", "Ask about the groups and activities currently available, including any age requirements, accessibility arrangements and how to take part."]] },
  school: { title: "A thoughtful first step in your child’s education.", text: "Tell us about your child, explore the learning environment and discuss the programmes available for their age. Admissions requirements, term dates and fees are explained before an application is completed.", faqs: [["How do we begin an admissions enquiry?", "Share your child’s age, the class or programme you are considering and your preferred start date. We will explain current availability, application requirements and the next step."], ["Can we visit before applying?", "Contact the academy to ask about visits, open days and appointments. Confirm the arrangements before travelling and bring any questions about learning, care and school life."]] },
  "music-label": { title: "Good work starts with a shared direction.", text: "Share your sound, your ambitions and the project you have in mind. Creative direction, deliverables, rights and release arrangements are discussed before a collaboration is agreed.", faqs: [["How can an artist or collaborator get in touch?", "Send a short introduction and links to work you have permission to share. Tell us what you are creating and the kind of collaboration you would like to explore."], ["Does submitting music create an agreement?", "No. Sending a demo or enquiry does not create a recording, management or release agreement. Rights, responsibilities and commercial terms must be agreed separately."]] },
  "med-spa": { title: "Informed choices for your skin.", text: "Begin with a discussion of your skin, routine and goals. Your practitioner can explain suitable options, limitations, fees and aftercare before you decide whether to proceed.", faqs: [["Do I need to know which treatment I want?", "No. A consultation is a place to discuss what you have noticed and the changes you would like to explore. Treatment choices depend on an individual suitability review."], ["How do I find out about fees and recovery?", "Ask for the current consultation fee and a personal treatment quote. Discuss preparation, recovery, potential risks and aftercare with your practitioner before agreeing to treatment."]] },
  construction: { title: "A clear brief. A practical plan.", text: "Share the site, drawings and scope you have in mind. A useful project plan brings together the work required, budget, approvals and programme, with responsibilities confirmed before work starts.", faqs: [["What information helps you prepare a project quote?", "Tell us the location, type of work, approximate scope and preferred timing. Share any drawings or specifications you are authorised to provide; a site assessment may be needed."], ["How are timelines and project changes agreed?", "The programme, inclusions and responsibilities are confirmed in the project agreement. Changes to scope, cost or timing should be reviewed and agreed before additional work begins."]] },
  "real-estate": { title: "Find a property that fits your next chapter.", text: "Start with your location, budget and property needs. Confirm current availability, arrange a viewing and ask for the information needed to make an informed decision before committing.", faqs: [["How do I arrange a property viewing?", "Tell us which property interests you and when you would like to visit. Availability and viewing arrangements are confirmed separately; an enquiry does not reserve a property."], ["What should I check before paying for a property?", "Review the property details, ownership documents and transaction terms. Seek appropriate independent legal and professional advice before paying or signing an agreement."]] },
  restaurant: { title: "Good food, with the details taken care of.", text: "Explore the menu, ask about ingredients and plan your visit. For a table, group occasion or special request, let us confirm the arrangements before you arrive.", faqs: [["Can I ask about ingredients or dietary needs?", "Yes. Tell the team about allergies or dietary requirements before ordering. Ask about current ingredients and preparation; do not assume an item is allergen-free."], ["How do I book a table or discuss a group visit?", "Send your preferred date, time and party size. The team will confirm availability, any deposit requirements and arrangements for your visit separately."]] },
  hotel: { title: "Make room for a considered stay.", text: "Share your dates, number of guests and the stay you have in mind. Confirm room availability, the current rate and the booking terms before making travel plans or a payment.", faqs: [["How do I check rooms for my dates?", "Tell us your arrival and departure dates, number of guests and any room preferences. We will confirm the available options and current rates."], ["Where can I find booking and cancellation terms?", "Ask for the terms attached to your selected rate, including check-in arrangements, deposits, changes and cancellations. A website enquiry is not a confirmed reservation."]] },
  fashion: { title: "Find your fit. Make it your own.", text: "Explore the collection, check measurements and ask about the details that matter to you. Availability, delivery and any alterations are confirmed before your order is agreed.", faqs: [["How do I choose the right size?", "Check the measurements for the item you are considering and compare them with a garment that fits you well. Ask for guidance if you are between sizes or need a particular fit."], ["How do I confirm delivery or returns?", "Ask about the current delivery options, timing and return conditions for your item before ordering. Custom or altered pieces may have different conditions."]] },
  retail: { title: "A little help finding the right thing.", text: "Browse the selection, ask about a product and confirm what is available. The team can explain current pricing, fulfilment options and any product-specific care or return information.", faqs: [["How do I check whether an item is available?", "Send the product name, option and quantity you need. Stock and prices are confirmed before an order is accepted; a displayed item is not a reservation."], ["Can I ask about collection, delivery or returns?", "Yes. Confirm the fulfilment options, expected timing and applicable return conditions before paying. Keep your order confirmation and receipt for follow-up."]] },
  "auto-service": { title: "Understand the fault before the work begins.", text: "Tell us what you have noticed about your vehicle and arrange an assessment. Findings, recommended work and a quote are explained before you authorise a repair.", faqs: [["What should I tell you when requesting a vehicle assessment?", "Include the make, model, year and the symptoms you have noticed, such as a noise, warning light or starting problem. Let us know if the vehicle can be driven safely."], ["Will you confirm the work and price before a repair?", "Ask for an assessment, the proposed scope and a current quote. Authorise the agreed work before it begins and request an update if further issues are found."]] },
  clinic: { title: "Care begins with understanding your concerns.", text: "Share the reason for your visit and ask about an appointment. The care team can explain the consultation process and the next step appropriate to your situation.", faqs: [["What should I bring to an appointment?", "Bring relevant medical information, current medication details and any documents requested when your appointment is arranged. You can also write down the questions you would like to discuss."], ["Can I use the website for an emergency?", "No. Website messages are not an emergency service. If you need urgent medical help, contact the appropriate local emergency service or an emergency care provider directly."]] },
  fitness: { title: "Build a routine that works for your life.", text: "Discuss your goals, experience and the movement you enjoy. Explore suitable sessions, ask about the schedule and agree a starting point that respects your current ability.", faqs: [["Can I start if I am new to exercise?", "Ask about sessions suitable for beginners and tell the team about your experience and any limitations. Seek advice from an appropriate healthcare professional where needed before starting a new routine."], ["How do I choose a session or package?", "Discuss your goals, availability and preferred format. Confirm the current schedule, price and booking conditions before committing to a session or package."]] },
  photography: { title: "A clear brief makes room for better work.", text: "Tell us about the people, place and purpose of your project. Agree the creative direction, deliverables and usage before the shoot, so everyone knows what the finished work needs to do.", faqs: [["What should I include in a photography or film enquiry?", "Share the occasion or project, location, preferred date, approximate duration and how the work will be used. Reference images can help explain the mood you have in mind."], ["How are delivery and image rights agreed?", "Confirm the deliverables, editing scope, delivery schedule and permitted usage in your booking agreement. Additional edits, licensing or formats should be discussed separately."]] },
  events: { title: "Bring the moving parts into one clear plan.", text: "Start with the occasion, the people and the atmosphere you want to create. We can discuss the brief, scope and practical arrangements before agreeing a plan for the event.", faqs: [["What information helps start an event enquiry?", "Tell us the type of occasion, preferred date, location, approximate guest count and budget range. Include any priorities that will shape the experience."], ["What happens before an event booking is confirmed?", "The scope, available date, fees and supplier responsibilities are reviewed and agreed. Ask about deposits, changes and cancellation conditions before confirming."]] },
  travel: { title: "Plan the details before the departure.", text: "Share where you would like to go, your dates and the experience you want. Review the proposed arrangements, current availability and booking conditions before confirming your trip.", faqs: [["What should I include in a travel enquiry?", "Tell us your destination, dates, departure location, number of travellers and the type of experience you want. Share personal identity documents only through an agreed secure process when required."], ["Are travel arrangements confirmed when I enquire?", "No. Availability, prices, entry requirements and supplier conditions must be checked for your trip. Review the final itinerary and terms before paying or making other commitments."]] },
  consultancy: { title: "A practical brief. A useful next step.", text: "Start with the decision or challenge you are working through. Define the desired outcome, agree the scope and understand the deliverables before beginning an engagement.", faqs: [["What should I include in a consultancy enquiry?", "Describe the challenge, the outcome you want, the people involved and your preferred timing. Avoid sending confidential records before an appropriate sharing arrangement is agreed."], ["How do we agree the scope and fees?", "We first clarify what support is needed, then confirm deliverables, responsibilities, fees and timing. A discovery enquiry does not itself create an engagement."]] },
  nonprofit: { title: "Find a meaningful way to take part.", text: "Explore the work, ask about current programmes and discuss how you would like to contribute. Participation, partnerships and donations should follow clear, confirmed arrangements.", faqs: [["How can I get involved or discuss a partnership?", "Tell us about your interests, location and the kind of contribution you have in mind. We will explain the programmes and opportunities currently available."], ["How do I confirm an official donation channel?", "Contact the organisation through its published details before sending funds. Ask how a donation will be acknowledged and whether any intended use needs to be agreed."]] },
};
for (const template of websiteTemplates) {
  const guide = starterGuides[template.sourceId || template.id];
  if (guide && template.document.featureText === "Good things begin with a conversation. Get to know our approach and find the next step that feels right for you.") {
    template.document.featureTitle = guide.title;
    template.document.featureText = guide.text;
    template.document.faqs = guide.faqs.map(([question, answer]) => ({ question, answer }));
  }
  if (template.id === "jewellery-luxe") template.document.aboutText = "Jewellery can hold a little of who we are: a favourite shape, a familiar texture, a feeling we return to. Our collection celebrates those quiet, personal connections.\n\nExplore pieces for everyday wear, meaningful gifts and special occasions. Ask about materials, sizing and care so you can choose a piece that feels right for you.";
  if (template.id === "bridal-aura") template.document.featureTitle = "Your bridal beauty experience";
}

// Three original, complete med-spa sites. Stock imagery illustrates care, not patient outcomes.
const newMedicalStarters = [
  { id: "aurelia-med-spa", name: "Medical Spa — Aurelia", brand: "Aurelia Med Spa", variant: "aurelia", accent: "#896844", paper: "#fcf8f0", ink: "#302821", hero: "glam-portrait", eyebrow: "SKIN CARE, WITH ROOM TO BE YOURSELF.", headline: "A softer approach.\nA more confident you.", intro: "Personal skin consultations, considered facial care and guidance for your everyday routine. Take time to explore your options in a space that puts your comfort first.", aboutTitle: "Care that sees the person, not just the skin.", aboutText: "Your skin tells a story, and your goals are personal. We begin by listening: to the changes you have noticed, the routine you live with and the questions you want answered.\n\nTogether, we can explore an individual approach to skin care. Suitable options, practical preparation and aftercare are explained before you decide on your next step. There is space to ask, reflect and choose at your own pace.", serviceTitles: ["Personal skin consultation", "Considered facial care", "Texture & tone discussion", "Your everyday skin routine"], serviceCopy: ["A conversation about your skin, sensitivities, routine and priorities. Ask questions and explore a suitable starting point with your practitioner.", "Discuss facial care options and the experience you are looking for. The team will explain suitability, preparation and the current service details before a visit is arranged.", "Explore concerns about the appearance of texture or uneven tone. Understand the options, their limitations and whether a particular approach is appropriate for your skin.", "Bring your current routine into the conversation. Discuss practical care, product use and follow-up so your plan fits the life you actually live."], featureTitle: "Thoughtful care, from hello to follow-up.", featureItems: ["Share your skin goals and the questions on your mind.", "Review suitable options, preparation and a personal quote.", "Make an informed decision without pressure.", "Understand aftercare and discuss a follow-up if needed."], philosophy: ["A personal conversation", "Clear, considered choices", "Care at your own pace"] },
  { id: "verve-aesthetics", name: "Aesthetic Clinic — Verve", brand: "Verve Aesthetics", variant: "verve", accent: "#173b54", paper: "#f7fafb", ink: "#112d40", hero: "doctor-smile", eyebrow: "CLEAR INFORMATION. PERSONAL DECISIONS.", headline: "Your questions.\nA clearer way forward.", intro: "Explore skin and aesthetic care through a consultation that starts with your goals. Understand the options, limitations and next steps before making a treatment decision.", aboutTitle: "A personal plan begins with a clear conversation.", aboutText: "Choosing aesthetic care should begin with understanding, not pressure. We make room to discuss what matters to you, review relevant information and explain the care options available.\n\nYour practitioner will discuss individual suitability, potential risks, costs and aftercare before any treatment is agreed. Where an option is not appropriate, the conversation can help you understand why and what to consider next.", serviceTitles: ["Aesthetic consultation", "Skin quality & texture", "Skin changes over time", "Review & care planning"], serviceCopy: ["Discuss your priorities and medical considerations with a practitioner. Learn what a proposed approach involves and which questions to ask before deciding.", "Explore concerns about the appearance and feel of your skin. Your practitioner will explain suitable options, expected recovery and the limitations of any proposed treatment.", "Talk about the changes you have noticed, including concerns about fine lines or uneven tone. A personal review helps establish what care may be appropriate.", "Review your experience, routine and goals with the team. Discuss aftercare, any concerns and whether a further consultation would be useful."], featureTitle: "Understand the plan before you proceed.", featureItems: ["Explain your goals and relevant health information.", "Discuss suitability, risks, alternatives and costs.", "Confirm your understanding before making a decision.", "Review aftercare instructions and follow-up arrangements."], philosophy: ["Questions welcomed", "Suitability considered", "Decisions explained"] },
  { id: "soma-skin-wellness", name: "Skin & Wellness — Soma", brand: "Soma Skin & Wellness", variant: "soma", accent: "#496149", paper: "#f5f4eb", ink: "#293c30", hero: "spa-care", eyebrow: "GOOD CARE. A LITTLE MORE ROOM TO BREATHE.", headline: "Feel at home\nin your own skin.", intro: "A considered approach to skin care, facial rituals and everyday wellbeing. Start with a conversation and find a routine that respects your skin, your pace and your priorities.", aboutTitle: "Skin care that belongs in everyday life.", aboutText: "A useful care plan should make sense for you: your skin, your comfort and the routine you can sustain. We begin by hearing what you would like to explore and what a good experience means to you.\n\nFrom an initial consultation to aftercare guidance, the focus is on clear choices and a manageable next step. Ask about the services currently available, the preparation involved and what you can expect before arranging a visit.", serviceTitles: ["Skin & routine consultation", "Facial care rituals", "Comfort & skin sensitivity", "Ongoing care conversations"], serviceCopy: ["Talk through your skin concerns, current products and everyday routine. Explore a starting point and the questions you would like to discuss with a practitioner.", "Discover the facial-care options available and ask about the experience, ingredients and preparation. Suitability and service details are confirmed before your visit.", "Share sensitivities or previous reactions before choosing a service. Your practitioner can explain the approach, relevant precautions and whether an option is appropriate.", "Make space to review your routine and the changes you have noticed. Discuss practical aftercare and the follow-up arrangements that may support your plan."], featureTitle: "Your care journey, at your own pace.", featureItems: ["Tell us about your skin and the routine you live with.", "Explore available services and discuss suitability.", "Choose a next step that feels informed and manageable.", "Keep the conversation open with clear aftercare guidance."], philosophy: ["Listen before planning", "Respect your routine", "Keep care understandable"] },
] as const;
for (const seed of newMedicalStarters) {
  const doc = JSON.parse(JSON.stringify(medicalDocument)) as WebsiteDocument;
  Object.assign(doc, { brandName: seed.brand, medicalVariant: seed.variant, medicalLayoutVersion: 2, accent: seed.accent, paper: seed.paper, ink: seed.ink, heroImage: `/template-photos/african/${seed.hero}.jpg`, eyebrow: seed.eyebrow, headline: seed.headline, intro: seed.intro, aboutTitle: seed.aboutTitle, aboutText: seed.aboutText, offeringsTitle: seed.variant === "verve" ? "Explore your consultation options." : seed.variant === "soma" ? "Care that fits your next chapter." : "A personal approach to your skin.", featureTitle: seed.featureTitle, featureText: "Your goals, relevant health information and individual suitability shape the conversation. Ask about preparation, risks, current fees and aftercare before deciding to proceed.", featureItems: [...seed.featureItems], contactTitle: "Let’s start with your questions.", contactText: "Tell us what you would like to explore and how we can reach you. We will discuss current availability and the next step. Sending an enquiry does not confirm an appointment.", seoTitle: `${seed.brand} | Personal Skin Consultations`, seoDescription: `${seed.intro} Explore our approach and request a consultation.`.slice(0, 320).trim() });
  doc.offerings = seed.serviceTitles.map((title, index) => ({ title, slug: ["consultation", "skin-care", "personal-care", "care-review"][index], description: seed.serviceCopy[index], image: `/template-photos/african/${["doctor-team", "spa-mask", "spa-treatment", "spa-care"][index]}.jpg`, benefits: ["Your questions discussed", "Individual suitability considered", "Costs and next steps explained"], preparation: "Tell your practitioner about sensitivities, medication and previous treatment. Follow the individual preparation and aftercare guidance you receive; do not rely on this website for medical advice." }));
  doc.faqs = [
    { question: "Do I need to choose a treatment before my first visit?", answer: "No. Start with a consultation if you would like help exploring your options. Tell the practitioner about your goals, routine and relevant health information so individual suitability can be discussed." },
    { question: "How do I find out about prices?", answer: "Ask for the current consultation fee and a personal quote. Confirm what is included, any preparation or follow-up costs and the applicable booking terms before proceeding." },
    { question: "Can you promise a particular result?", answer: "No specific result can be promised from information on a website. Outcomes, suitability and recovery vary. Discuss the potential benefits, limitations, alternatives and risks with your practitioner." },
    { question: "What should I mention before an appointment?", answer: "Tell your practitioner about sensitivities, relevant medical conditions, medicines and previous procedures. Share private health information through the clinic’s agreed consultation process, not a public chat or general enquiry form." },
    { question: "Does my enquiry confirm an appointment?", answer: "No. The team confirms availability, the service and appointment arrangements separately. Ask about current cancellation and rescheduling conditions before making a booking." },
    { question: "What happens after a treatment?", answer: "Follow the individual aftercare instructions supplied by your practitioner. Ask who to contact if you have a concern and whether follow-up is recommended for the care you receive." },
  ];
  doc.gallery = [{ src: doc.heroImage, alt: "Editorial portrait illustrating personal care for African skin" }, { src: "/template-photos/african/portrait-elder.jpg", alt: "Mature African man in a portrait celebrating confidence at every age" }, { src: "/template-photos/african/spa-mask.jpg", alt: "African woman taking time for a gentle skin-care ritual" }, { src: "/template-photos/african/doctor-team.jpg", alt: "African healthcare professionals discussing a personal approach to care" }];
  doc.beauty = { ...doc.beauty!, stylists: [], philosophy: [...seed.philosophy], hours: [{ day: "Consultations", hours: "By appointment · contact us for current availability" }], pages: [
    ["", "Personal skin care", doc.intro], ["about", seed.aboutTitle, doc.aboutText], ["services", "Explore care options", doc.intro], ["gallery", "A considered care experience", "Explore editorial photography that illustrates our approach to personal care. These images are not before-and-after results."], ["faqs", "Questions before your visit", "Understand consultations, suitability, prices, booking arrangements and aftercare before choosing your next step."], ["book", "Request a consultation", doc.contactText], ["contact", "Contact the clinic", doc.contactText],
  ].map(([path, title, description]) => ({ path, title: `${title} | ${seed.brand}`.slice(0, 100).trim(), description: description.slice(0, 320).trim() })) };
  websiteTemplates.unshift({ id: seed.id, sourceId: seed.id, name: seed.name, kind: "website", category: "Beauty & Aesthetics", layout: "wellness", sectionOrder: ["offerings", "about", "feature", "gallery", "faq"], document: doc });
}

export const templatePageKind = (
  template: WebsiteTemplate,
): "website" | "landing" =>
  template.kind === "landing" || template.id === "blank-landing"
    ? "landing"
    : "website";
export const designedTemplateCount = websiteTemplates.filter(
  (t) => t.kind !== "blank",
).length;
export const getWebsiteTemplate = (id: string | null | undefined) =>
  websiteTemplates.find((t) => t.id === id);
/** Keep legacy blank definitions for rendering, but never offer them for new sites. */
export const isSelectableWebsiteTemplate = (
  template: WebsiteTemplate | null | undefined,
): template is WebsiteTemplate => Boolean(template && template.kind !== "blank" && !template.document.blank);
export const selectableWebsiteTemplates = websiteTemplates.filter(isSelectableWebsiteTemplate);
export const getSelectableWebsiteTemplate = (id: string | null | undefined) =>
  selectableWebsiteTemplates.find((template) => template.id === id);
export const defaultWebsiteTemplateId = "nacre-aesthetics";

export const templateEditorPath = (id: string) =>
  getSelectableWebsiteTemplate(id)
    ? `/business/website/template?template=${encodeURIComponent(id)}`
    : "/business/templates";
export const templateLoginPath = (id: string) =>
  getSelectableWebsiteTemplate(id)
    ? `/login?template=${encodeURIComponent(id)}`
    : "/login";
/** Rebrand text and metadata without changing routes, image URLs or a customer's own content. */
export function personalizeWebsiteDocument(source: WebsiteDocument, identity: WebsiteIdentity): WebsiteDocument {
  const document = JSON.parse(JSON.stringify(source)) as WebsiteDocument;
  const oldName = document.brandName;
  const name = identity.brandName?.trim().slice(0, 120);
  if (name && name !== oldName) {
    const replacements = [[oldName, name], [oldName.toUpperCase(), name.toUpperCase()], [oldName.toLowerCase(), name.toLowerCase()]].filter(([from]) => Boolean(from));
    const protectedKeys = new Set(["id", "slug", "path", "src", "url", "href", "heroImage", "aboutImage", "logoUrl", "email", "phone", "address", "design", "medicalVariant", "medicalLayoutVersion", "legalVariant", "reviews"]);
    const visit = (value: unknown, key = ""): unknown => {
      if (protectedKeys.has(key)) return value;
      if (typeof value === "string") {
        if (/^https?:|^\//.test(value)) return value;
        const match = replacements.find(([from]) => value.includes(from));
        return match ? value.replaceAll(match[0], match[1]) : value;
      }
      if (Array.isArray(value)) return value.map(entry => visit(entry, key));
      if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([field, entry]) => [field, visit(entry, field)]));
      return value;
    };
    Object.assign(document, visit(document));
    document.brandName = name;
    if (document.design === "legal" && document.legalVariant !== "family") document.headline = name.toUpperCase().replace(/\s&\s/, "\n& ");
    if (document.seoTitle) document.seoTitle = document.seoTitle.slice(0, 100).trim();
    if (document.seoDescription) document.seoDescription = document.seoDescription.slice(0, 320).trim();
    if (document.beauty) document.beauty.pages = document.beauty.pages.map(page => ({ ...page, title: page.title.slice(0, 100).trim(), description: page.description.slice(0, 320).trim() }));
  }
  if (identity.logoUrl !== undefined) document.logoUrl = identity.logoUrl.trim();
  const legacyContact = document.contactDetails ? {} : { email: document.beauty?.contact.email || "", phone: document.beauty?.contact.phone || "", address: document.beauty?.contact.address || "" };
  const contact: WebsiteContactDetails = { ...legacyContact, ...document.contactDetails };
  for (const key of ["email", "phone", "address", "city", "state"] as const) if (!contact[key]) delete contact[key];
  let touched = false;
  for (const key of ["email", "phone", "address", "city", "state"] as const) if (identity[key] !== undefined) {
    touched = true;
    const value = identity[key]!.trim();
    if (value) contact[key] = value; else delete contact[key];
  }
  if (touched) {
    if (Object.keys(contact).length) document.contactDetails = contact; else delete document.contactDetails;
    if (document.beauty) document.beauty.contact = { ...document.beauty.contact, email: contact.email || "", phone: contact.phone || "", address: [contact.address, contact.city, contact.state].filter(Boolean).join(", ") };
  }
  return document;
}

/** New sites retain useful copy and photography; fictional people, reviews and sample prices do not become customer facts. */
export function templateDraft(id: string, brandName?: string, identity: WebsiteIdentity = {}): WebsiteDocument {
  const template = getWebsiteTemplate(id);
  if (!template) throw new Error("Unknown website template.");
  const document = JSON.parse(JSON.stringify(template.document)) as WebsiteDocument;
  document.logoUrl = "";
  document.reviews = [];
  for (const offering of document.offerings) delete offering.price;
  if (document.beauty) {
    document.beauty.stylists = [];
    document.beauty.contact = { phone: "", email: "", address: "", whatsapp: "", mapUrl: "" };
    document.beauty.hours = [{ day: "Opening times", hours: "Contact us to confirm current availability" }];
  }
  return parseWebsiteDocument(personalizeWebsiteDocument(document, { ...identity, brandName: brandName?.trim() || identity.brandName }));
}
export function parseWebsiteDocument(raw: unknown): WebsiteDocument {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error("Invalid website content.");
  if (JSON.stringify(raw).length > 64000)
    throw new Error("Website content is too large.");
  const source = raw as Record<string, unknown>;
  const blank = source.blank === true;
  const text = (record: Record<string, unknown>, key: string, max: number) => {
    const value = record[key];
    if (
      typeof value !== "string" ||
      (!blank && !value.trim()) ||
      value.length > max
    )
      throw new Error(`Please check ${key}.`);
    return value.trim();
  };
  const image = (value: string) => {
    if (value === "") return "";
    if (
      /^\/template-art\/[a-z0-9-]+\.svg$/.test(value) ||
      /^\/template-photos\/(?:beauty|legal|african|coffee)\/[a-z0-9-]+\.jpg$/.test(
        value,
      )
    )
      return value;
    try {
      const url = new URL(value);
      if (url.protocol === "https:" && !url.username && !url.password)
        return value;
    } catch {}
    throw new Error("Images must use HTTPS or bundled template artwork.");
  };
  // Removing a photograph is valid; required text and other URL fields keep
  // their existing validation rules.
  const imageText = (record: Record<string, unknown>, key: string) => {
    const value = record[key];
    if (typeof value !== "string" || value.length > 2000)
      throw new Error(`Please check ${key}.`);
    return image(value.trim());
  };
  const list = (key: string, limit: number) => {
    const value = source[key];
    if (
      !Array.isArray(value) ||
      (!blank && !value.length) ||
      value.length > limit ||
      value.some((v) => !v || typeof v !== "object" || Array.isArray(v))
    )
      throw new Error(`Please check ${key}.`);
    return value as Record<string, unknown>[];
  };
  if (source.version !== 1)
    throw new Error("Unsupported website content version.");
  const result: Record<string, unknown> = { version: 1 };
  if (source.medicalLayoutVersion !== undefined) {
    if (source.medicalLayoutVersion !== 2 || source.design !== "medical" || !["aurelia", "verve", "soma"].includes(String(source.medicalVariant)))
      throw Error("Unsupported medical layout version.");
    result.medicalLayoutVersion = 2;
  }
  if (source.design !== undefined) {
    if (
      !["legal", "dressmaker", "jewellery", "cosmetics", "medical", "coffee"].includes(
        String(source.design),
      )
    )
      throw Error("Unsupported website design.");
    result.design = source.design;
    if (source.medicalVariant !== undefined) {
      if (source.design !== "medical" || !["forest", "cinematic", "aurelia", "verve", "soma"].includes(String(source.medicalVariant)))
        throw Error("Unsupported medical website variant.");
      result.medicalVariant = source.medicalVariant;
    }
    if (source.legalVariant !== undefined) {
      if (source.legalVariant !== "family")
        throw Error("Unsupported website legal variant.");
      result.legalVariant = "family";
    }
    if (typeof source.demoContent !== "boolean")
      throw Error("Please check demonstration content settings.");
    result.demoContent = source.demoContent;
    if (source.aboutImage !== undefined)
      result.aboutImage = imageText(source, "aboutImage");
  }
  if (blank) result.blank = true;
  for (const [key, max] of Object.entries({
    brandName: 120,
    eyebrow: 160,
    headline: 240,
    intro: 1000,
    ctaLabel: 60,
    aboutTitle: 200,
    aboutText: 5000,
    offeringsTitle: 160,
    galleryTitle: 160,
    featureTitle: 240,
    featureText: 2000,
    faqTitle: 160,
    contactTitle: 240,
    contactText: 2000,
  }))
    result[key] = text(source, key, max);
  for (const key of ["accent", "paper", "ink"]) {
    const value = text(source, key, 7);
    if (!/^#[0-9a-f]{6}$/i.test(value))
      throw new Error("Choose valid six-digit hex colours.");
    result[key] = value;
  }
  result.heroImage = imageText(source, "heroImage");
  result.offerings = list("offerings", 12).map((v) => {
    const offering: WebsiteOffering = {
      title: text(v, "title", 120),
      description: text(v, "description", 1200),
    };
    for (const [key, max] of [
      ["slug", 80],
      ["category", 80],
      ["duration", 80],
      ["price", 120],
      ["preparation", 1200],
    ] as const)
      if (v[key] !== undefined) {
        if (typeof v[key] !== "string" || v[key].length > max)
          throw Error(`Please check service ${key}.`);
        offering[key] = v[key].trim();
      }
    if (offering.slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(offering.slug))
      throw Error("Please check service slug.");
    if (v.image !== undefined) offering.image = imageText(v, "image");
    if (v.benefits !== undefined) {
      if (
        !Array.isArray(v.benefits) ||
        v.benefits.length > 8 ||
        v.benefits.some(
          (b) => typeof b !== "string" || !b.trim() || b.length > 240,
        )
      )
        throw Error("Please check service benefits.");
      offering.benefits = v.benefits.map((b) => String(b).trim());
    }
    return offering;
  });
  result.gallery = list("gallery", 12).map((v) => {
    if (typeof v.alt !== "string" || v.alt.length > 200 || /[\u0000-\u001f<>]/.test(v.alt)) throw new Error("Please check the image description.");
    return {
      src: imageText(v, "src"),
      alt: v.alt.trim(),
      ...(v.category !== undefined ? { category: text(v, "category", 80) } : {}),
    };
  });
  result.faqs = list("faqs", 12).map((v) => ({
    question: text(v, "question", 240),
    answer: text(v, "answer", 2000),
  }));
  if (
    !Array.isArray(source.featureItems) ||
    (!blank && !source.featureItems.length) ||
    source.featureItems.length > 12 ||
    source.featureItems.some(
      (v) => typeof v !== "string" || !v.trim() || v.length > 240,
    )
  )
    throw new Error("Please check your feature points.");
  result.featureItems = source.featureItems.map((v) => String(v).trim());
  if (source.logoUrl !== undefined)
    result.logoUrl = source.logoUrl ? image(text(source, "logoUrl", 2000)) : "";
  if (source.imageMetadata !== undefined) {
    if (!source.imageMetadata || typeof source.imageMetadata !== "object" || Array.isArray(source.imageMetadata) || Object.keys(source.imageMetadata).length > 100)
      throw new Error("Please check image descriptions.");
    const metadata: Record<string, { alt: string }> = {};
    for (const [url, entry] of Object.entries(source.imageMetadata)) {
      if (!url || url.length > 2000 || !entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Please check image descriptions.");
      image(url);
      const alt = (entry as Record<string, unknown>).alt;
      if (typeof alt !== "string" || alt.length > 200 || /[\u0000-\u001f<>]/.test(alt)) throw new Error("Please check image descriptions.");
      metadata[url] = { alt: alt.trim() };
    }
    result.imageMetadata = metadata;
  }
  for (const [key, max] of [
    ["seoTitle", 100],
    ["seoDescription", 320],
  ] as const)
    if (source[key] !== undefined) {
      if (typeof source[key] !== "string" || source[key].length > max)
        throw new Error(`Please check ${key}.`);
      result[key] = source[key].trim();
    }
  if (source.whatsapp !== undefined) result.whatsapp = parseWebsiteWhatsAppSettings(source.whatsapp);
  if (source.contactDetails !== undefined) {
    if (!source.contactDetails || typeof source.contactDetails !== "object" || Array.isArray(source.contactDetails)) throw Error("Please check business contact details.");
    const contact = source.contactDetails as Record<string, unknown>;
    const checked: WebsiteContactDetails = {};
    for (const [key, max] of Object.entries({ email: 254, phone: 40, address: 300, city: 100, state: 100 })) {
      const value = contact[key];
      if (value === undefined || value === "") continue;
      if (typeof value !== "string" || value.length > max || /[\u0000-\u001f<>]/.test(value)) throw Error("Please check business contact details.");
      if (key === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) throw Error("Please check the business email.");
      if (key === "phone" && !/^[+()\d .-]+$/.test(value)) throw Error("Please check the business phone.");
      checked[key as keyof WebsiteContactDetails] = value.trim();
    }
    if (Object.keys(checked).length) result.contactDetails = checked;
  }
  if (source.serviceAreas !== undefined) {
    if (
      !Array.isArray(source.serviceAreas) ||
      source.serviceAreas.length > 30 ||
      source.serviceAreas.some(
        (v) => typeof v !== "string" || !v.trim() || v.length > 120,
      )
    )
      throw new Error("Please check service areas.");
    result.serviceAreas = source.serviceAreas.map((v) => String(v).trim());
  }
  if (source.socials !== undefined) {
    if (!Array.isArray(source.socials) || source.socials.length > 8)
      throw new Error("Please check social links.");
    result.socials = source.socials.map((v) => {
      if (
        !v ||
        typeof v !== "object" ||
        ![
          "instagram",
          "facebook",
          "linkedin",
          "youtube",
          "tiktok",
          "x",
        ].includes(v.platform)
      )
        throw new Error("Please check social platform.");
      const url = image(text(v, "url", 2000));
      if (!url.startsWith("https://"))
        throw new Error("Social links must use HTTPS.");
      return { platform: v.platform, url };
    });
  }
  if (source.reviews !== undefined) {
    if (!Array.isArray(source.reviews) || source.reviews.length > 20)
      throw new Error("Please check reviews.");
    result.reviews = source.reviews.map((v) => {
      if (
        !v ||
        typeof v !== "object" ||
        !Number.isInteger(v.rating) ||
        v.rating < 1 ||
        v.rating > 5
      )
        throw new Error("Please check review rating.");
      const name = text(v, "name", 120),
        quote = text(v, "quote", 2000);
      if (!name || !quote) throw new Error("Please check reviews.");
      return { name, quote, rating: v.rating };
    });
  }
  if (source.beauty !== undefined) {
    const b = source.beauty as Record<string, unknown>;
    if (!b || b.version !== 2 || typeof b.demoContent !== "boolean")
      throw Error("Please check beauty design version.");
    const values = (key: string, max: number) => {
      const a = b[key];
      if (
        !Array.isArray(a) ||
        a.length > max ||
        a.some((v) => !v || typeof v !== "object" || Array.isArray(v))
      )
        throw Error(`Please check beauty ${key}.`);
      return a as Record<string, unknown>[];
    };
    const contact = b.contact as Record<string, unknown>;
    if (!contact || typeof contact !== "object" || Array.isArray(contact))
      throw Error("Please check salon contact details.");
    const optionalText = (
      v: Record<string, unknown>,
      key: string,
      max: number,
    ) => {
      if (typeof v[key] !== "string" || v[key].length > max)
        throw Error(`Please check ${key}.`);
      return v[key].trim();
    };
    const email = optionalText(contact, "email", 254),
      phone = optionalText(contact, "phone", 40),
      whatsapp = optionalText(contact, "whatsapp", 40),
      mapUrl = optionalText(contact, "mapUrl", 2000);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw Error("Please check salon email.");
    if (
      [phone, whatsapp].some(
        (v) =>
          v &&
          (!/^\+?[\d ()-]{7,40}$/.test(v) ||
            v.replace(/\D/g, "").length < 7 ||
            v.replace(/\D/g, "").length > 15),
      )
    )
      throw Error("Please check salon phone.");
    if (mapUrl && !image(mapUrl).startsWith("https://"))
      throw Error("Please check map URL.");
    if (
      !Array.isArray(b.philosophy) ||
      b.philosophy.length > 8 ||
      b.philosophy.some(
        (v) => typeof v !== "string" || !v.trim() || v.length > 240,
      )
    )
      throw Error("Please check salon philosophy.");
    result.beauty = {
      version: 2,
      ...(b.design === "atelier" ||
      b.design === "luxe" ||
      b.design === "barber" ||
      b.design === "spa" ||
      b.design === "bridal" ||
      b.design === "nail" ||
      b.design === "extensions" ||
      b.design === "tress" ||
      b.design === "tattoo"
        ? { design: b.design }
        : {}),
      demoContent: b.demoContent,
      aboutImage: imageText(b, "aboutImage"),
      philosophy: b.philosophy,
      stylists: values("stylists", 8).map((v) => ({
        name: text(v, "name", 100),
        role: text(v, "role", 120),
        bio: text(v, "bio", 1200),
        image: imageText(v, "image"),
      })),
      hours: values("hours", 14).map((v) => ({
        day: text(v, "day", 100),
        hours: text(v, "hours", 100),
      })),
      contact: {
        email,
        phone,
        whatsapp,
        mapUrl,
        address: optionalText(contact, "address", 500),
      },
      pages: values("pages", 40).map((v) => {
        const path = optionalText(v, "path", 120);
        if (
          !/^(?:about|services(?:\/[a-z0-9-]+)?|notes\/[a-z0-9-]+|gallery|faqs|book|contact|aftercare|guest-spots(?:\/[a-z0-9-]+)?)?$/.test(
            path,
          )
        )
          throw Error("Please check salon page path.");
        return {
          path,
          title: text(v, "title", 100),
          description: text(v, "description", 320),
        };
      }),
    };
    if (b.guestSpots !== undefined) {
      const guests = values("guestSpots", 12).map((g) => ({
        city: text(g, "city", 120),
        studio: text(g, "studio", 120),
        dates: text(g, "dates", 160),
        description: text(g, "description", 800),
        image: imageText(g, "image"),
      }));
      if (new Set(guests.map(beautyGuestSlug)).size !== guests.length)
        throw Error("Please use unique guest studio locations.");
      (result.beauty as BeautyContent).guestSpots = guests;
    }
    if (b.comparison !== undefined) {
      const c = b.comparison;
      if (!c || typeof c !== "object" || Array.isArray(c))
        throw Error("Please check comparison photographs.");
      const comparison = c as Record<string, unknown>;
      (result.beauty as BeautyContent).comparison = {
        leftImage: imageText(comparison, "leftImage"),
        rightImage: imageText(comparison, "rightImage"),
        leftLabel: text(comparison, "leftLabel", 80),
        rightLabel: text(comparison, "rightLabel", 80),
        caption: text(comparison, "caption", 500),
      };
    }
    const slugs = (result.offerings as WebsiteOffering[]).map((o, i) =>
      beautyServiceSlug(o, i),
    );
    if (new Set(slugs).size !== slugs.length)
      throw Error("Please check duplicate service slugs.");
    if ((result.beauty as BeautyContent).design === "spa") {
      const notes = (result.faqs as WebsiteDocument["faqs"]).map((f, i) =>
        beautyNotePath(f.question, i),
      );
      if (new Set(notes).size !== notes.length)
        throw Error("Please use unique care-note titles.");
    }
    const pages = (result.beauty as BeautyContent).pages.map((p) => p.path);
    if (new Set(pages).size !== pages.length)
      throw Error("Please check duplicate page SEO settings.");
  }
  if (result.design === "legal") {
    const paths = beautyPagePaths(result as WebsiteDocument);
    if (new Set(paths).size !== paths.length)
      throw Error("Please use unique practice and article titles.");
  }
  if (
    result.design === "dressmaker" ||
    result.design === "jewellery" ||
    result.design === "cosmetics" ||
    result.design === "coffee"
  ) {
    const slugs = (result.offerings as WebsiteOffering[]).map(
      beautyServiceSlug,
    );
    if (new Set(slugs).size !== slugs.length)
      throw Error("Please use unique collection names or URLs.");
  }
  if (result.design === "jewellery" || result.design === "cosmetics") {
    const categories = jewelleryCategories(result as WebsiteDocument);
    if (new Set(categories.map((c) => c.slug)).size !== categories.length)
      throw Error("Please use unique product category URLs.");
  }
  if (result.design === "medical" && !(result.beauty as BeautyContent | undefined)?.version)
    throw Error("Medical templates require complete care and contact settings.");
  return result as WebsiteDocument;
}

export function beautyServiceSlug(service: WebsiteOffering, index: number) {
  return (
    service.slug ||
    service.title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 80) ||
    `service-${index + 1}`
  );
}
export function beautyNotePath(question: string, index: number) {
  return (
    "notes/" + beautyServiceSlug({ title: question, description: "" }, index)
  );
}
export function beautyGuestSlug(
  guest: { city: string; studio: string },
  index: number,
) {
  return beautyServiceSlug(
    { title: guest.city + " " + guest.studio, description: "" },
    index,
  );
}
export function beautyPagePaths(doc: WebsiteDocument) {
  if (doc.design === "legal")
    return [
      "",
      "about",
      "practice-areas",
      ...doc.offerings.map(
        (o, i) => "practice-areas/" + beautyServiceSlug(o, i),
      ),
      "attorneys",
      "insights",
      ...doc.faqs.map(
        (f, i) =>
          "insights/" +
          beautyServiceSlug({ title: f.question, description: "" }, i),
      ),
      "contact",
    ];
  return doc.beauty?.version === 2
    ? [
        "",
        "about",
        "services",
        ...doc.offerings.map((o, i) => "services/" + beautyServiceSlug(o, i)),
        "gallery",
        ...(doc.design === "medical" && doc.beauty.pages.some(page => page.path === "faqs") ? ["faqs"] : []),
        "book",
        "contact",
        ...(doc.beauty.design === "spa"
          ? doc.faqs.map((f, i) => beautyNotePath(f.question, i))
          : []),
        ...(doc.beauty.design === "tattoo"
          ? [
              "aftercare",
              "guest-spots",
              ...(doc.beauty.guestSpots || []).map(
                (g, i) => "guest-spots/" + beautyGuestSlug(g, i),
              ),
            ]
          : []),
      ]
    : [""];
}
export function beautyPageMeta(doc: WebsiteDocument, path: string) {
  if (doc.design === "legal") {
    const practice = doc.offerings.find(
      (o, i) => path === "practice-areas/" + beautyServiceSlug(o, i),
    );
    const article = doc.faqs.find(
      (f, i) =>
        path ===
        "insights/" +
          beautyServiceSlug({ title: f.question, description: "" }, i),
    );
    const label = (
      {
        about: doc.aboutTitle,
        "practice-areas": doc.offeringsTitle,
        attorneys: doc.galleryTitle,
        insights: doc.faqTitle,
        contact: doc.contactTitle,
      } as Record<string, string>
    )[path];
    return {
      title:
        path === ""
          ? doc.seoTitle || doc.brandName
          : `${practice?.title || article?.question || label || doc.brandName} | ${doc.brandName}`.slice(
              0,
              100,
            ),
      description: (
        practice?.description ||
        article?.answer ||
        (path === "about"
          ? doc.aboutText
          : path === "contact"
            ? doc.contactText
            : doc.seoDescription) ||
        doc.intro
      ).slice(0, 160),
    };
  }
  const custom = doc.beauty?.pages.find((p) => p.path === path);
  const service = doc.offerings.find(
    (o, i) => path === "services/" + beautyServiceSlug(o, i),
  );
  const guest =
    doc.beauty?.design === "tattoo"
      ? doc.beauty.guestSpots?.find(
          (g, i) => path === "guest-spots/" + beautyGuestSlug(g, i),
        )
      : undefined;
  const note =
    doc.beauty?.design === "spa"
      ? doc.faqs.find((f, i) => beautyNotePath(f.question, i) === path)
      : undefined;
  return {
    title:
      (path === "" ? doc.seoTitle : undefined) ||
      custom?.title ||
      (guest
        ? `${guest.studio} · ${guest.city} | ${doc.brandName}`.slice(0, 100)
        : undefined) ||
      (note
        ? `${note.question} | ${doc.brandName}`.slice(0, 100)
        : service
          ? doc.beauty?.design === "bridal" ||
            doc.beauty?.design === "nail" ||
            doc.beauty?.design === "extensions" ||
            doc.beauty?.design === "tress" ||
            doc.beauty?.design === "tattoo"
            ? `${service.title} | ${doc.brandName}`.slice(0, 100)
            : service.title
          : doc.seoTitle || doc.brandName),
    description:
      (path === "" ? doc.seoDescription : undefined) ||
      custom?.description ||
      guest?.description ||
      service?.description ||
      (note ? note.answer.slice(0, 155) : undefined) ||
      doc.seoDescription ||
      doc.intro,
  };
}

export function jewelleryCategories(doc: WebsiteDocument) {
  const names = [
    ...new Map(
      doc.offerings.map((o) => {
        const n = o.category?.trim() || "The collection";
        return [n.toLowerCase(), n] as const;
      }),
    ).values(),
  ];
  return names.map((name, i) => ({
    name,
    slug: beautyServiceSlug({ title: name, description: "" }, i),
  }));
}
/** Every website has real routes; landing-page templates retain anchor navigation. */
export function websitePagePaths(
  template: WebsiteTemplate,
  doc = template.document,
): string[] {
  if (templatePageKind(template) === "landing") return [""];
  if (doc.design === "legal" || doc.beauty?.version === 2)
    return beautyPagePaths(doc);
  if (doc.design === "jewellery" || doc.design === "cosmetics")
    return [
      "",
      "shop",
      ...jewelleryCategories(doc).map((c) => "shop/" + c.slug),
      ...doc.offerings.map(
        (o, i) =>
          (doc.design === "cosmetics" ? "products/" : "pieces/") +
          beautyServiceSlug(o, i),
      ),
      "about",
      "editorial",
      "care",
      "contact",
    ];
  if (doc.design === "dressmaker")
    return [
      "",
      "atelier",
      "collection",
      ...doc.offerings.map((o, i) => "collection/" + beautyServiceSlug(o, i)),
      "our-process",
      "gallery",
      "faqs",
      "contact",
    ];
  return [
    "",
    "about",
    "services",
    "contact",
    ...template.sectionOrder
      .filter((k) =>
        ["gallery", "areas", "reviews", "feature", "faq"].includes(k),
      )
      .map(
        (k) =>
          (
            ({
              areas: "service-areas",
              feature: "approach",
              faq: "faqs",
            }) as Record<string, string>
          )[k] || k,
      ),
  ];
}
export function websitePageMeta(
  template: WebsiteTemplate,
  doc: WebsiteDocument,
  path: string,
) {
  if (doc.design === "legal" || doc.beauty?.version === 2) {
    const meta = beautyPageMeta(doc, path);
    return {
      ...meta,
      description: meta.description.replace(/\s+/g, " ").slice(0, 160),
      heading: doc.brandName,
    };
  }
  if (doc.design === "coffee") return {
    heading: doc.headline,
    title: (doc.seoTitle || doc.brandName + " | Coffee & good company").slice(0, 100),
    description: (doc.seoDescription || doc.intro).replace(/\s+/g, " ").slice(0, 160),
  };
  const look =
    doc.design === "dressmaker" ||
    doc.design === "jewellery" ||
    doc.design === "cosmetics"
      ? doc.offerings.find(
          (o, i) =>
            path ===
            (doc.design === "cosmetics"
              ? "products/"
              : doc.design === "jewellery"
                ? "pieces/"
                : "collection/") +
              beautyServiceSlug(o, i),
        )
      : undefined;
  const category =
    doc.design === "jewellery" || doc.design === "cosmetics"
      ? jewelleryCategories(doc).find((c) => path === "shop/" + c.slug)
      : undefined;
  const labels: Record<string, string> = {
    shop: "Shop the collection",
    editorial: "The journal",
    care: "Care & questions",
    about: "About us",
    services: "Services",
    gallery: "Gallery",
    "service-areas": "Service areas",
    reviews: "Customer reviews",
    approach: "Our approach",
    faqs: "Frequently asked questions",
    contact: "Contact us",
    atelier: "Our atelier",
    collection: "The collection",
    "our-process": "Our process",
  };
  const descriptions: Record<string, string> = {
    shop: doc.offerings.map((o) => o.title).join(" · "),
    editorial: doc.featureText,
    care: doc.faqs[0]?.answer || doc.intro,
    about: doc.aboutText,
    atelier: doc.aboutText,
    services: doc.offerings
      .map((o) => o.title + ": " + o.description)
      .join(" "),
    collection: doc.offerings.map((o) => o.title).join(" · "),
    "our-process": doc.featureText,
    approach: doc.featureText,
    gallery: doc.gallery.map((p) => p.alt).join(". "),
    faqs: doc.faqs[0]?.answer || doc.intro,
    contact: doc.contactText,
    "service-areas": doc.serviceAreas?.join(" · ") || doc.contactText,
    reviews:
      "Read genuine customer feedback about " +
      doc.brandName +
      " and get in touch to discuss your needs.",
  };
  const heading =
    look?.title ||
    category?.name ||
    labels[path] ||
    doc.headline ||
    doc.brandName;
  return {
    heading,
    title: path
      ? `${heading} | ${doc.brandName}`.slice(0, 100)
      : doc.seoTitle || `${doc.brandName} | ${template.name}`,
    description: (
      look?.description ||
      (category
        ? `Explore ${category.name.toLowerCase()} at ${doc.brandName}. ${doc.intro}`
        : "") ||
      (path ? descriptions[path] : doc.seoDescription) ||
      doc.intro ||
      `Learn more about ${doc.brandName || "this business"}, explore services and get in touch.`
    )
      .replace(/\s+/g, " ")
      .slice(0, 160),
  };
}
export function websitePageHref(base: string, path: string) {
  const prefix = base.replace(/\/$/, "");
  return path ? `${prefix}/${path}` : prefix || "/";
}
