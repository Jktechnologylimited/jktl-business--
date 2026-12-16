/**
 * Every font this app loads is bundled locally and exposed through its
 * existing CSS variable. Production builds do not depend on Google Fonts
 * response URLs or network availability.
 *
 * The dashboard uses Plus Jakarta Sans throughout its interface, matching
 * the Main site. Customer websites retain seven independent font pairings,
 * including the classic Cormorant Garamond / Plus Jakarta Sans pairing.
 * Typeface choices, weights and saved font-pair identifiers are preserved.
 */
import localFont from "next/font/local";
export const cormorantGaramond = localFont({
  src: "./fonts/cormorant-garamond-variable.woff2",
  weight: "500 700", style: "normal", variable: "--font-cormorant-garamond",
  display: "swap", adjustFontFallback: "Times New Roman",
});
export const plusJakartaSans = localFont({
  src: "./fonts/plus-jakarta-sans-variable.woff2",
  weight: "200 800", style: "normal", variable: "--font-plus-jakarta-sans",
  display: "swap", adjustFontFallback: "Arial",
});
export const jetBrainsMono = localFont({
  src: "./fonts/jetbrains-mono-variable.woff2",
  weight: "100 800", style: "normal", variable: "--font-jetbrains-mono",
  display: "swap", adjustFontFallback: "Arial",
});

export const baloo2 = localFont({
  src: "./fonts/baloo-2-variable.woff2",
  weight: "600 700", style: "normal", variable: "--font-baloo-2",
  display: "swap", adjustFontFallback: "Arial",
});
export const quicksand = localFont({
  src: "./fonts/quicksand-variable.woff2",
  weight: "300 700", style: "normal", variable: "--font-quicksand",
  display: "swap", adjustFontFallback: "Arial",
});

export const playfairDisplay = localFont({
  src: "./fonts/playfair-display-variable.ttf",
  weight: "600 700",
  style: "normal",
  variable: "--font-playfair-display",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});
export const poppins = localFont({
  src: [
    { path: "./fonts/poppins-regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/poppins-medium.ttf", weight: "500", style: "normal" },
    { path: "./fonts/poppins-semibold.ttf", weight: "600", style: "normal" },
  ],
  variable: "--font-poppins",
  display: "swap",
  adjustFontFallback: "Arial",
});

export const fraunces = localFont({
  src: "./fonts/fraunces-variable.ttf",
  weight: "500 600",
  style: "normal",
  variable: "--font-fraunces",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});
export const workSans = localFont({
  src: "./fonts/work-sans-variable.woff2",
  weight: "100 900", style: "normal", variable: "--font-work-sans",
  display: "swap", adjustFontFallback: "Arial",
});

export const bebasNeue = localFont({
  src: "./fonts/bebas-neue-regular.woff2",
  weight: "400", style: "normal", variable: "--font-bebas-neue",
  display: "swap", adjustFontFallback: "Arial",
});
export const manrope = localFont({
  src: "./fonts/manrope-variable.woff2",
  weight: "200 800", style: "normal", variable: "--font-manrope",
  display: "swap", adjustFontFallback: "Arial",
});

export const spaceGrotesk = localFont({
  src: "./fonts/space-grotesk-variable.ttf",
  weight: "500 600",
  style: "normal",
  variable: "--font-space-grotesk",
  display: "swap",
  adjustFontFallback: "Arial",
});
export const inter = localFont({
  src: "./fonts/inter-variable.woff2",
  weight: "100 900", style: "normal", variable: "--font-inter",
  display: "swap", adjustFontFallback: "Arial",
});

/** Every font `.variable` used anywhere in the site-font system — applied
 * together on the public site's root so all their CSS custom properties are
 * available to reference, regardless of which single pairing is active. */
export const ALL_SITE_FONT_VARIABLES = [
  cormorantGaramond.variable,
  plusJakartaSans.variable,
  baloo2.variable,
  quicksand.variable,
  playfairDisplay.variable,
  poppins.variable,
  fraunces.variable,
  workSans.variable,
  bebasNeue.variable,
  manrope.variable,
  spaceGrotesk.variable,
  inter.variable,
].join(" ");

export interface SiteFontPair {
  id: string;
  label: string;
  /** One-line description shown under the label in the picker — where this
   * pairing sits on the girlie-to-professional spectrum you asked for. */
  vibe: string;
  /** A `var(--font-x)` reference — NOT the `.variable` class name. Applying
   * a font's `.variable` class (see `ALL_SITE_FONT_VARIABLES`) is what
   * *defines* `--font-x`; this is what *reads* it back for the currently
   * chosen pairing. */
  displayVar: string;
  bodyVar: string;
}

/** Seven display+body pairings a business can choose for their public
 * website, spanning playful/feminine to buttoned-up corporate. Order
 * matters for the picker — laid out in that same spectrum. */
export const SITE_FONT_PAIRS: SiteFontPair[] = [
  { id: "playful", label: "Playful", vibe: "Rounded and fun", displayVar: "var(--font-baloo-2)", bodyVar: "var(--font-quicksand)" },
  { id: "romantic", label: "Romantic", vibe: "Soft and feminine", displayVar: "var(--font-playfair-display)", bodyVar: "var(--font-poppins)" },
  { id: "chic", label: "Chic", vibe: "Trendy and editorial", displayVar: "var(--font-fraunces)", bodyVar: "var(--font-work-sans)" },
  { id: "classic", label: "Classic", vibe: "Elegant and traditional", displayVar: "var(--font-cormorant-garamond)", bodyVar: "var(--font-plus-jakarta-sans)" },
  { id: "bold", label: "Bold & Glam", vibe: "Confident and statement-making", displayVar: "var(--font-bebas-neue)", bodyVar: "var(--font-manrope)" },
  { id: "modern", label: "Modern", vibe: "Clean and tech-forward", displayVar: "var(--font-space-grotesk)", bodyVar: "var(--font-inter)" },
  { id: "professional", label: "Professional", vibe: "Plain and corporate", displayVar: "var(--font-inter)", bodyVar: "var(--font-inter)" },
];

export function getSiteFontPair(id: string): SiteFontPair {
  return SITE_FONT_PAIRS.find((p) => p.id === id) ?? SITE_FONT_PAIRS[3]; // "classic"
}
