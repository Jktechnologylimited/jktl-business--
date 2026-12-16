# Bundled Fraunces

`fraunces-variable.ttf` is the normal variable Fraunces typeface from the official Google Fonts repository:
https://github.com/google/fonts/tree/main/ofl/fraunces

Original file: `Fraunces[SOFT,WONK,opsz,wght].ttf`.
License: SIL Open Font License 1.1, included in `OFL-Fraunces.txt`.

Loaded using `next/font/local` with the existing `--font-fraunces` variable and 500–600 weight range. This bypasses the Google font URL import-map error reported by Turbopack on Vercel. Existing font-pair identifiers and customer selections remain unchanged.

## Bundled Space Grotesk

`space-grotesk-variable.ttf` is the unmodified normal variable font from
https://github.com/google/fonts/tree/main/ofl/spacegrotesk (`SpaceGrotesk[wght].ttf`).
Its SIL Open Font License 1.1 is in `SPACE-GROTESK-OFL.txt`.

Space Grotesk encountered the same Turbopack Google font import-map error during local production verification. Loading it through `next/font/local` preserves the existing 500–600 weights, `--font-space-grotesk` variable and Modern font-pair identifier.

## Bundled Playfair Display and Poppins

The unchanged official files from
https://github.com/google/fonts/tree/main/ofl/playfairdisplay and
https://github.com/google/fonts/tree/main/ofl/poppins are bundled as:

- `playfair-display-variable.ttf` — `PlayfairDisplay[wght].ttf`, loaded at the existing 600–700 weights and `--font-playfair-display` variable.
- `poppins-regular.ttf`, `poppins-medium.ttf`, `poppins-semibold.ttf` — the existing 400, 500 and 600 normal weights, using `--font-poppins`.

Their SIL Open Font License 1.1 texts are included as `PLAYFAIR-DISPLAY-OFL.txt`
and `POPPINS-OFL.txt`. The local files avoid the Google response URL format that
caused `next/font` to fail when extracting font-file extensions during production
validation. Existing font-pair IDs and template selections are unchanged.

## Remaining bundled typefaces

The remaining Google Fonts families are bundled as compact WOFF2 files to remove
Google stylesheet and font downloads from production builds. These are the same
normal typefaces already selected by the application. Each family includes its
SIL Open Font License 1.1 text alongside the asset.

| Typeface | Asset | Available weight axis |
| --- | --- | --- |
| Cormorant Garamond | `cormorant-garamond-variable.woff2` | 300–700 |
| Plus Jakarta Sans | `plus-jakarta-sans-variable.woff2` | 200–800 |
| JetBrains Mono | `jetbrains-mono-variable.woff2` | 100–800 |
| Baloo 2 | `baloo-2-variable.woff2` | 400–800 |
| Quicksand | `quicksand-variable.woff2` | 300–700 |
| Work Sans | `work-sans-variable.woff2` | 100–900 |
| Bebas Neue | `bebas-neue-regular.woff2` | 400 (static) |
| Manrope | `manrope-variable.woff2` | 200–800 |
| Inter | `inter-variable.woff2` | 100–900 |

Sources are the official [Google Fonts repository](https://github.com/google/fonts)
at revision `99c71a05dd6b9e1224bd42d3ecef52ad91f72f65`.
`local-fonts-manifest.json` records the exact source paths and URLs, original and
bundled SHA-256 hashes, license paths, axes and byte sizes.

The official normal TTF files were converted to WOFF2 using installed fontTools
and Node.js's built-in Brotli compression. All character coverage is retained.
The conversion was checked against every glyph outline, horizontal metric and
variable-font table. Inter's additional optical-size axis is fixed at its
official default of 14, matching the former Google Fonts request that varied only
weight. Its full glyph coverage and weight range are retained; every default
glyph outline and horizontal metric matches the original. Standard axis
instancing may round variation coordinates slightly at nondefault weights; the
manifest records the observed sub-font-unit rounding from an additional check.
