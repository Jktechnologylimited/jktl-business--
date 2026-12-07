"use client";
import { usePathname } from "next/navigation";
import { startVisiblePolling } from "@/lib/browser/visible-polling";
import { EMPTY_APPEARANCE, parsePublicAppearance, type PublicAppearance } from "@/lib/seasonal-appearance";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
type Feature = {
  slug: string;
  route: string;
  show_new: boolean;
  ends_at: string | null;
};
const Context = createContext<{ features: Feature[]; appearance: PublicAppearance }>({ features: [], appearance: EMPTY_APPEARANCE });
export function FeatureBadgeProvider({ children }: { children: ReactNode }) {
  const [features, setFeatures] = useState<Feature[]>([]);
  const [appearance, setAppearance] = useState<PublicAppearance>(EMPTY_APPEARANCE);
  const pathname = usePathname();
  const badgesNeeded =
    !/^\/(?:template-canvas|chatbots|sites|website-preview|website-invitation|sales-preview|sales-checkout)(?:\/|$)/.test(pathname || "") &&
    !/^\/templates\/[^/]+/.test(pathname || "");
  useEffect(() => {
    if (!badgesNeeded) return;
    let active = true;
    async function refresh() {
      try {
        const r = await fetch("/api/public/features", { cache: "default" });
        if (!r.ok) {
          if (active) { setFeatures([]); setAppearance(EMPTY_APPEARANCE); }
          return;
        }
        const d = await r.json();
        if (active) setAppearance(parsePublicAppearance(d.appearance));
        if (active && Array.isArray(d.features)) {
          const now = Date.now();
          setFeatures(
            d.features.map((feature: Feature) => ({
              ...feature,
              show_new:
                feature.show_new &&
                (!feature.ends_at || Date.parse(feature.ends_at) > now),
            })),
          );
        }
      } catch {
        if (active) { setFeatures([]); setAppearance(EMPTY_APPEARANCE); }
      }
    }
    const stop = startVisiblePolling(refresh, 300000, 300000);
    return () => {
      active = false;
      stop();
    };
  }, [badgesNeeded]);
  return <Context.Provider value={{ features, appearance }}>{children}</Context.Provider>;
}
export function useSeasonalAppearance(surface: keyof PublicAppearance) {
  return useContext(Context).appearance[surface];
}
export function FeatureBadge({
  slug,
  route,
}: {
  slug?: string;
  route?: string;
}) {
  const { features } = useContext(Context);
  const normalized = route
    ?.split("?")[0]
    .replace(/^https:\/\/business\.jktl\.com\.ng/, "");
  const aliases: Record<string, string> = {
    "/products/customer-management": "customers",
    "/products/bookings-sales": "bookings",
    "/products/invoicing-payments": "payments",
    "/products/inventory-expenses": "inventory",
    "/products/business-email": "business-email",
    "/products/domains": "domains",
    "/products/custom-websites": "custom",
    "/products/website-builder": "website-builder",
    "/products/business-tools": "business-tools",
    "/products/ai-receptionist": "ai-receptionist",
    "/games/business-tycoon": "tycoon",
  };
  const feature = features.find(
    (f) =>
      f.slug === (slug || aliases[normalized || ""]) || f.route === normalized,
  );
  if (!feature?.show_new) return null;
  return (
    <span
      aria-label="New feature"
      style={{
        display: "inline-flex",
        alignItems: "center",
        marginInlineStart: 6,
        padding: "3px 6px",
        borderRadius: 5,
        background: "#c9a84c",
        color: "#060e2a",
        fontSize: 9,
        fontWeight: 800,
        lineHeight: 1.2,
        letterSpacing: ".04em",
        verticalAlign: "middle",
      }}
    >
      NEW
    </span>
  );
}
