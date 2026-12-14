import { middleware } from "../middleware";
import type { NextRequest } from "next/server";

// Next discovers this convention beside src/app. The shared router remains at
// the root so its pure request behavior can be exercised independently.
export function proxy(request: NextRequest) {
  return middleware(request);
}

// Next statically reads matcher values from the convention file itself.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.png|apple-touch-icon.png|manifest.webmanifest|icon-.*\\.png|sw.js|jktl-logo.png|template-photos/|template-art/|template-previews/|fonts/|game-covers/|brand/|integrations/|affiliate-materials/|api/site-metrics(?:/|$)).*)",
  ],
};
