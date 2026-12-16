# Persistent Client Websites preview links

Implementation is prepared for review. It has not been deployed, and migration 087 has not been applied to production.

## Existing mechanism

Client Websites already uses `/website-preview/[token]`, not an expiring signed JWT. A cryptographically random 32-byte token is hashed with SHA-256 and matched against `client_website_drafts.preview_hash`.

Expiration was enforced in three places: the database required token and expiry to be present together; creating a preview always set `now() + 7 days`; and preview reads required `preview_expires_at > now()`. Creating another link replaced the token. Revocation erased the hash and expiration, so older revoked tokens cannot be recovered.

## Implemented behavior

- New preview links default to **Never expire**, represented by a real SQL `NULL` expiration.
- Owners can select 7, 30, 60 or 90 days, or a future custom date/time. The selected mode and absolute expiration are stored persistently.
- Reopening Share Preview returns the existing URL. Repeated or concurrent creation requests return the winning active link instead of rotating it.
- Ordinary draft saves, template/content changes and deployments leave preview tokens untouched. Reloading a valid link reads the latest saved draft.
- Expiration changes retain the token and URL. Expired and revoked links cannot be restored through the ordinary expiration action; they require explicit Reactivate.
- Revoke disables subsequent public reads immediately after the database write. It also expires any finite deadline immediately so an older deployment that only checks expiration cannot serve the revoked link. Reactivate explicitly restores an eligible existing token with the selected expiration. Regenerate creates a new token and immediately invalidates the previous URL.
- Link status is separate from website stage: Not created, Active, Expired or Revoked versus Draft, Invited or Handed over/Published.

## Existing-link compatibility

Migration 087 preserves every existing expiration timestamp, including currently valid seven-day links. This is intentional: the deployment's prebuild migration runs while the previous app may still serve traffic, and that app cannot read a `NULL` expiration. Owners can change an existing active link to Never expire after deployment without changing its URL.

Expired links remain expired. Historical revocation markers are recovered from the existing audit history where available; migration does not restore public access. Replaying migrations 082 and 087 does not reset owner-chosen expiration settings or tokens.

A read-only production audit found 18 drafts: 16 unexpired preview records, one expired preview record and no handed-over drafts. It confirmed the original `client_website_drafts_check1` expiry constraint and that the new lifecycle columns are not yet present. No tokens or client details were retrieved by that audit.

Older records contain only hashes, so the original raw URL cannot be reconstructed for the Copy field. Already-shared URLs continue working under their configured access. Owners may change their expiration or explicitly reactivate an eligible expired link while retaining its original URL. If the original URL has been lost, Regenerate is an explicit replacement that closes the old URL. An older revoked link whose hash was erased must receive a replacement rather than being silently restored.

## Storage and migration

`migrations/087_persistent_client_previews.sql` reuses `client_website_drafts` and is registered in the existing prebuild migration runner. It adds:

- `preview_token`: the opaque, read-only bearer capability retained in a server-only field so the authorized owner can copy the same URL after reloading.
- `preview_revoked_at`, `preview_created_at`, `preview_updated_at` and `preview_last_accessed_at`.
- `preview_access_count`: a coarse count of recorded access intervals, not an exact page-view or unique-visitor total.
- `preview_expiration_mode` and `preview_settings_initialized` for persistent settings and replay-safe legacy initialization.

It removes the legacy check that required an expiration whenever a preview hash exists, retains hash uniqueness, and adds format/uniqueness protection for stored opaque tokens. Existing hashes and expiry values are not rewritten. Legacy creation/update metadata is backfilled from existing draft timestamps and revocation history.

## Authorization and owner review

The existing `manage_client_websites` permission remains owner-only. Every management query also checks that the current actor created the draft and remains an enabled, non-revoked platform owner. A second owner, another Team role or a customer business account cannot modify that draft's preview settings.

An active link does not approve outreach. The UI states this explicitly, and preview operations do not alter website invitation/review stage, send messages or publish websites. Existing owner review remains manual. The current workspace does not have a separate Team/Beke approval tracker; this update preserves its permissions rather than adding one. Sales Engine code and its paused state are unchanged.

## Security, privacy and access logging

New tokens use `crypto.randomBytes(32)`. Public validation still uses SHA-256 and checks active/revoked status, optional expiration, handover state and current creator authority on every request. Raw tokens, invitation credentials, account email and administrative fields are excluded from the public preview payload. Stored preview URLs are returned only through the protected owner actions; they provide no login, editor, billing or CRM authority.

The preview page applies the existing shared, hashed-IP rate limiter at 120 valid-format requests per minute. Malformed tokens are rejected before a database read. Successful reads record an access timestamp at most once per 15 minutes using a single read/log query, with no raw token or IP written into lifecycle audit records. Creation and management operations also have shared owner rate limits.

The existing read-only TemplateCanvas remains in use: no iframe scripts, booking/payment submissions, account management or external demo links are enabled. Internal multipage navigation and responsive layouts are retained.

## SEO and freshness

The existing route remains force-dynamic and sends private/no-store cache headers, `X-Robots-Tag: noindex, nofollow, noarchive`, no-referrer and frame-embedding restrictions. Its metadata also disables indexing. Preview URLs remain absent from public sitemaps and are not used as published-site canonicals.

No shared cache is introduced for private preview content. Every reload validates current lifecycle state and reads the current saved document, so changes and revocations do not depend on waiting for a cache to expire.

## Handover

The existing acceptance workflow closes preview access when the site is handed over. It now also clears the copyable preview token and records closure metadata. Reactivation and regeneration are refused for handed-over drafts. Subsequent preview revocation does not alter the accepted website's ID, content, publication state, owner account, invoices or subscriptions.

## Interface

The existing Share Preview tab contains one preview settings panel with a copyable URL, status, expiration selector and lifecycle actions. Custom dates use the administrator's device timezone and are validated server-side. Reactivation and replacement require explicit confirmation; an exposed token should be replaced. Unsaved website edits must be saved before creating, renewing or changing a preview, while revocation stays available.

## Validation

- 32 distinct database/service regression cases passed: 15 preview-lifecycle tests and 17 existing Client Websites/logo tests.
- Tests include explicit-clock expiration boundaries, all presets/custom dates, migration compatibility/replay, stable URLs through edits and service reloads, competing creates, expiration/revocation races, audit events, creator/role isolation, coarse access logging, rate limits and handover preservation.
- Offline browser tests passed at 1440, 390 and 320 pixels with no page errors or horizontal overflow, covering permanent links, settings persistence, confirmation/cancellation, legacy links, handover, stale-state recovery, navigation and existing invitation/editor/logo flows.
- Standalone TypeScript, focused ESLint and the complete production webpack build passed. The final build generated 598 pages and retained the dynamic `/website-preview/[token]` route and Proxy entry point. The installed Next.js version emitted its existing security-upgrade advisory; dependencies were not changed in this feature.
- Tests use isolated PGlite databases and mocked browser actions. No production database changes, prospect messages, invitations, charges or production rename/reactivation were performed. Competing-operation tests are isolated PostgreSQL-engine tests, not a live multi-connection Neon load test.

## Remaining limitations and release

Legacy hash-only URLs cannot be reconstructed; previously erased revoked hashes require replacement. Existing links retain their old expiry until an owner changes it. The existing workspace has no separate Team/Beke approval tracker. Access timestamps are deliberately coarse.

Deploy the code and migration together when authorized. No new environment variables, external services or dependencies are required.
