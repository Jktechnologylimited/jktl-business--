# Client websites is the Owner starting point

The Owner signs in to `/admin/client-websites`; Customers navigation places it before Businesses. Other team roles retain their existing landing pages and permissions. Client website creation, private owner email details and invitations remain Owner-only and creator-scoped.

## Progress

The workspace shows counts across all drafts created by the signed-in active Owner. The current stage is derived from saved records: Drafts, Preview ready (an active preview link), Awaiting acceptance (an invited client), Handed over (accepted, currently unpublished), Published (accepted and currently published). These five buckets are mutually exclusive. The heading also totals all accepted handovers, including published sites. They are website progress counts, not verified payment totals.

Choose a stage to filter the paginated list. Filters retain their stage when moving between pages. Needs attention includes expired preview/invitation links, unknown/failed invitation delivery and sending states older than five minutes. Each website suggests its next step. Save, preview and invitation actions refresh progress; Refresh progress fetches the latest saved and published state. No background polling, public cache or new database table is used.

## Disabled Sales Engine

The separate Sales Engine and Outreach Queue are removed from navigation. Their authenticated bookmarks, including legacy query variants, redirect to Client websites. New private Sales Engine actions and old prospect-engine actions are blocked on the server. Queued demo/AI generation is not claimed; legacy prospect email sequences and automated prospect site building are paused. Existing records and pending jobs are retained.

Existing sales preview and checkout links remain valid according to their original expiry rules. Signed webhooks, server verification and the paid invitation/activation queue continue with their existing checks. An Owner can open a Client website draft linked to an existing sales order to view or reconcile that payment; the check reuses the original verification action and never initializes a charge. New Client website drafts retain the existing free handover flow; paid plans continue through the normal Business upgrade/billing routes.

No customer records, existing subscriptions, permissions, payment terms or registrar operations are changed. No live customers, messages or charges are created by local tests. The update is held locally until deployment is requested.

## Client logo uploads

Create and edit forms include Upload logo, a preview, Replace logo and Remove logo. PNG, JPEG and WebP files up to 3 MB are supported. The server decodes and re-encodes the whole logo, preserving aspect ratio and transparency while bounding pixels and output size. The optional existing HTTPS logo URL field remains available. Creation, save, sharing and handover wait for in-progress uploads; editing an invited website remains locked as before.

Uploaded logos use the existing Business database through additive migration `085_client_website_logos.sql`, included in the existing deployment migration runner. No Blob account, new database, customer account or additional environment variable is needed. The image asset URL is saved in the ordinary template document and retained through preview and client acceptance. Removing a logo clears the reference without deleting an image another website may still use.

Only an active platform Owner may upload, with the existing authorization and rate-limit helpers and a second database-side role check. Duplicate normalized uploads by the same Owner reuse their image record. Public image responses contain only normalized PNG bytes and use immutable CDN caching, nosniff and a restrictive CSP. Uploaded logos remain available after handover or removal of the preparing account; no owner/client identity is exposed by the public image route.

## Proof at the end of shared demos

Valid private Client website previews and legacy Sales previews finish with a clearly labelled JKTL showcase after the website demo: three existing, published JKTL case studies and up to three published customer reviews with current public consent. Case-study links open in a new tab without sending the private preview URL as a referrer. Images are existing lazy-loaded public screenshots; no new storage service is used.

The reviews use the same public-only, allowlisted read as the existing public review API, cached for 60 seconds. Successful moderation and consent withdrawal immediately expire that cache. Empty/unavailable feedback hides the reviews without hiding the client work or breaking the preview. No sample reviews or invented outcomes are generated. Preview-token validation still runs before loading feedback; the private document and token are never cached. The showcase is outside the template document and is not copied into a published customer website, catalogue template, editor or handover.
