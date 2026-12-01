JKTL seasonal navigation

Manage both apps at **Admin → Feature Management → Seasonal appearance** (`/admin/features`). The existing `manage_features` permission protects reads and saves. Main website and Business app have independent controls and a logo preview:

- Automatic: Christmas throughout December; Easter from Palm Sunday through Easter Monday, using Nigeria time.
- Christmas: a small illustrated Christmas hat on the JKTL navigation logo.
- Easter: small illustrated pastel eggs on that logo.
- Off: no seasonal artwork. This explicit choice remains saved across deployments and automatic calendar changes.

Save appearance, then refresh the destination app. Existing CDN caching can delay visibility by up to a minute. Tabs left open use the existing five-minute visible-tab refresh; there is no new polling loop or additional browser request for appearance. The existing `/api/public/features` response supplies both badges and resolved decorative values. Feature badges and product permissions retain their original behavior.

Artwork is original inline SVG, ignored by screen readers and pointer events. The logo, navigation dimensions, keyboard controls, themes and links are preserved. No particle effects, emoji, external graphics, autoplay or seasonal animations are added. Customer-authored website branding, invoices and emails are untouched. Shared workspace navigation uses the Business setting; other logo uses are undecorated unless explicitly opted in.

Migration `081_seasonal_appearance.sql` adds one singleton settings row with independent modes, a revision and update attribution. The normal Business prebuild includes it; the regular migration runner discovers it too. The insert uses `ON CONFLICT DO NOTHING`, preserving an explicit Off choice. Saves use revision checks and write the existing distribution audit in the same SQL statement. No production migration or settings change is performed during local checks.

When releasing, deploy Business with its normal additive migration before Main, so the shared public endpoint supports appearance. New clients safely show no decoration if that endpoint is unavailable or still sends an older response. A missing appearance setting leaves feature badges available and sends an uncached, decoration-free response. Both public apps retain their existing static/ISR architecture.

Validation: `node tests/seasonal-appearance.test.mjs`, scoped ESLint and TypeScript in both repositories, production builds, and local browser checks of Christmas/Easter/Off at desktop and mobile widths. Tests use fixtures and an in-memory database, never live accounts or payments.

Local verification on 1 December 2026: both production builds and their TypeScript checks passed; scoped lint passed; four seasonal safety tests and eight existing CPU/polling checks passed. Twenty-seven browser checks covered both apps at 1440/390/320px, independent settings, customer-template isolation, and light/dark admin previews. The private settings component was previewed with fixture props; permission and persistence behavior was tested against an in-memory database. Logs and screenshots are in `/tmp/jktl-seasonal-01dec/`. No production migration, commit, push or deployment was performed.

These results record the pre-release checks. The user subsequently authorized production deployment; deployment status and live verification are reported separately.
