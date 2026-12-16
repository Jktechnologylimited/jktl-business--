# Professional free website addresses

Implementation prepared on 14 December 2026. At the implementation handoff, no production deployment, database migration or customer rename had been performed. Release verification is recorded separately.

## Findings

- Signup appended a random suffix to every business name, regardless of availability. Team and invitation account containers also used UUID-derived addresses.
- Primary and additional websites already shared the `website_subdomains` namespace. The previous rename trigger released the old address instead of retaining it.
- The older website-settings action allowed address edits through the general settings form and did not enforce the current owner/manager membership. Address changes now have a separate owner-only workflow.
- The internal organization slug `demo` is a reporting/reminder sentinel. New automatic allocations exclude it; historical addresses are preserved.
- JKTL Main has no generator that needs changing for these Business-hosted sites. No Main files changed.

## Read-only production audit

The configured Business database contained 30 primary profiles and two additional websites: four primary and one additional website were published. Eight primary addresses exceeded 30 characters. All 32 addresses had matching registry ownership, with no case-insensitive collisions. No verified custom domains were present in these profile records; custom-domain behavior was verified with isolated fixtures.

The existing Business hostname returned HTTP 200. An unused wildcard hostname completed HTTPS and returned the expected tenant-route HTTP 404 from Vercel. No DNS or Vercel configuration was changed. The existing wildcard certificate/routing infrastructure is reused.

## Address generation and selection

`src/lib/subdomain.ts` provides shared normalization, candidate generation and validation. New names are lowercase, 3–30 characters, with single internal hyphens permitted. Generated bases are compact and generally at most 24 characters. Examples:

| Business name | First suggestion |
| --- | --- |
| Bloom Health | `bloomhealth` |
| Bloom Health Medical Diagnostics | `bloomhealth` |
| Jay Tha Poppa Studios | `jaythapoppastudios` |
| Luxe Beauty Salon | `luxebeauty` |

`src/lib/subdomain-allocation.ts` checks existing registry claims and organization slugs, then attempts an atomic account/site creation. Conflicts try meaningful name, country, location and category variants, followed by simple numbered variants. At most three random fallbacks are attempted after the deterministic candidates are exhausted. Explicit customer selections fail on collision instead of silently choosing a different address. Unrelated uniqueness errors, such as a duplicate account email, are not retried as hostname conflicts.

The existing creation form suggests a name, permits editing, debounces checks and discards stale responses. Alternatives are labeled available only after backend checks. Creation/reservation and publishing remain separate, with confirmation of the exact public address before publication. Existing valid DNS labels up to 63 characters remain publishable without forced renaming.

## Permissions and safeguards

- Active business owners and managers can create and edit websites under existing permissions. Only the active business owner can rename an existing address.
- The JKTL account owner can manage primary and additional addresses from the existing `/admin` customer table. This control is not available to other Team roles.
- Renames bind the actor and organization to the authenticated session. SQL rechecks current authority and the expected previous address during the write.
- Shared database rate limits protect availability checks, website creation and renames. Platform, security and support names are reserved. Existing names and aliases cannot be claimed by another site, including another site in the same organization.
- Publishing requires a valid DNS address and its current, matching registry reservation. Private drafts with no primary hostname can still be saved.
- General settings saves cannot change an address or undo a concurrent rename. Rename revision increments also prevent stale template editors from overwriting newer content.

## Migration 086

`migrations/086_professional_subdomains.sql` is registered in the existing `scripts/prepare-website-templates.mjs` migration runner. It:

1. Adds `is_alias` and `created_at` to the shared registry.
2. Refuses migration if current profile/site ownership does not match the registry.
3. Retains global hostname uniqueness, adds case-insensitive uniqueness, and uses partial unique indexes for one current address per site.
4. Allows multiple unpublished primary account containers with an empty address, without reserving artificial public names.
5. Provides the `website_subdomain_aliases` view and `website_address_changes` audit table.
6. Replaces the existing trigger so a rename retains the old address as an alias in the same atomic operation.

It does not rewrite any existing address, website ID, organization slug, content, ownership, invoice, subscription, analytics or customer record. Replay of migrations 073 and 086 is covered by tests, including existing aliases and historical names. The current deployment runner applies migration batches in one database transaction. Production migration is applied by the deployment's existing prebuild step.

## Redirects, SEO and custom domains

Aliases refer to stable organization/site IDs and resolve directly to the current address. Repeated renames and restoring one's own previous address do not create redirect chains. Published alias requests receive permanent HTTP 308 redirects, retaining paths, escaped path characters and query parameters. Deleted or unpublished targets do not reveal a draft; registry claims remain protected while the site exists.

Redirects use trusted, validated destinations. Browser URL headers are overwritten by the routing entry point; client-supplied headers cannot select another destination. Shared static assets bypass tenant routing, while legitimate file-suffixed customer paths can still redirect. `src/proxy.ts` is the statically configured Next.js entry point beside `src/app`, delegating to the existing root router. This avoids differing root-middleware discovery between build engines.

Current canonicals and public sitemaps use the current free hostname or the verified primary custom domain. Additional sites do not inherit another site's custom domain. Old-host sitemap and robots requests redirect as well. Redirect responses are not stored in browser/CDN caches, so subsequent renames or domain changes cannot leave stale chains. Existing public routes stay dynamic; this work does not add a database lookup to middleware for ordinary wildcard requests.

The free hostname remains usable while a custom domain is pending. Existing custom-domain verification and manual Vercel SSL/domain activation are preserved. Choosing a readable free address does not require a subscription.

## Affected routes and code

| Surface | Changes |
| --- | --- |
| `/business/website`, `/business/website/new` | Suggested/edited addresses, availability, owner rename, valid links for empty primary containers |
| `/business/website/template` and `?site=...` | Exact-address publish confirmation, first-address reservation, revision-safe publishing, legacy-name support |
| `/admin` | Owner-only, on-demand management of a customer's primary and additional addresses |
| `/sites/[subdomain]`, nested pages, robots and sitemap | Stable-ID alias resolution, redirects, current canonical origin |
| Signup, Team workspace bootstrap, prospect generation, invitation acceptance | Shared clean allocator and atomic account creation |

Primary implementation files: `src/lib/subdomain.ts`, `src/lib/subdomain-allocation.ts`, `src/lib/websites/{model,service,rename}.ts`, `src/lib/actions/{multiple-website-actions,admin-website-address-actions,business-actions,website-template-actions}.ts`, `src/lib/db/{auth,organizations,public}.ts`, `src/lib/website-template-store.ts`, `src/lib/team-business-access.ts`, `src/lib/prospects/build-site.ts`, `src/lib/client-websites/claim.ts`, the existing website UI components, the admin business table, public site pages and routing entry points. No new dependencies were added.

## Validation

- PGlite integration coverage includes migration replay, reserved names, case collisions, competing claims, stale renames, aliases across repeated renames, owner/admin authority, tenant separation and preservation of content/billing/custom-domain records.
- Existing signup, Team, client handover, logo, prospect/Sales and partner publishing regressions were exercised. Fixtures and mocked provider boundaries were used; no live charges or emails were created.
- Styled browser tests passed at 1440px desktop and 390px mobile in light and dark mode, with no horizontal overflow or page errors. Tests cover stale availability responses, owner versus manager controls, explicit confirmation, empty primary address reservation followed by revision-checked publishing, and grandfathered long-address publishing.
- Competing operations were exercised in isolated PGlite PostgreSQL fixtures. No live multi-connection Neon load test, production rename or live custom-domain upgrade was performed.
- All 41 domain-specific checks across the allocator, migration/reservation, website service, legacy save guards, administrator controls and redirects passed. Broader related template, Team, signup, handover, Sales, game-routing, indexing and CPU-regression suites also passed.
- Real HTTP checks passed with isolated Next.js 16.4.2 applications under both webpack and Turbopack: wildcard/direct/file/sitemap aliases returned HTTP 308 with exact paths and queries; a verified custom host returned 200; an unverified custom-host alias returned 404. Redirects were HTTP responses, not streamed HTML refreshes.
- Standalone TypeScript and focused ESLint passed. The complete webpack production build passed, including TypeScript, 598 generated pages and the discovered Proxy entry. Public customer sites remained dynamic.
- Production uses Next.js's supported `next build --webpack` command. The initial Vercel Turbopack build compiled, passed TypeScript and generated all pages, then failed because the adapter expected `server/middleware.js.nft.json`. In this installed Next.js version, the Proxy-to-middleware trace normalization is performed on the webpack path. The validated webpack output contains that trace and its dependencies. No framework upgrade or application routing changes are required for this build correction.
- Typeface assets are bundled with `next/font/local`, including the remaining nine families previously requested through Google Fonts. This removes the Google URL parser failure confirmed for Baloo 2 during Vercel compilation. Existing font exports, CSS variables, weight selections and website font-pair IDs are retained. Official sources, asset hashes and licenses are recorded in `src/lib/fonts/local-fonts-manifest.json` and the font directory README.
- Full-repository lint reports 110 pre-existing errors and 16 warnings, primarily CommonJS browser fixtures and an unescaped apostrophe in `src/components/domains/partner-domain-order.tsx`. Focused checks on changed source files pass; unrelated lint issues were left unchanged. The build also prints an existing Next.js security advisory; no framework upgrade was included in this focused change.

## Release safeguards

Review and deploy the code and migration together when authorized. The live preflight is clean, but migration intentionally stops if ownership becomes inconsistent before release. Do not remove aliases to free names for other customers. Do not roll back to the old rename trigger after customers have changed names: older code releases reservations and does not understand the retained alias namespace. Implementation verification does not perform customer renames or live custom-domain activation.
