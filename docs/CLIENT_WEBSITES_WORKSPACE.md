# Client websites is the Owner starting point

The Owner signs in to `/admin/client-websites`; Customers navigation places it before Businesses. Other team roles retain their existing landing pages and permissions. Client website creation, private owner email details and invitations remain Owner-only and creator-scoped.

## Progress

The workspace shows counts across all drafts created by the signed-in active Owner. The current stage is derived from saved records: Drafts, Preview ready (an active preview link), Awaiting acceptance (an invited client), Handed over (accepted, currently unpublished), Published (accepted and currently published). These five buckets are mutually exclusive. The heading also totals all accepted handovers, including published sites. They are website progress counts, not verified payment totals.

Choose a stage to filter the paginated list. Filters retain their stage when moving between pages. Needs attention includes expired preview/invitation links, unknown/failed invitation delivery and sending states older than five minutes. Each website suggests its next step. Save, preview and invitation actions refresh progress; Refresh progress fetches the latest saved and published state. No background polling, public cache or new database table is used.

## Disabled Sales Engine

The separate Sales Engine and Outreach Queue are removed from navigation. Their authenticated bookmarks, including legacy query variants, redirect to Client websites. New private Sales Engine actions and old prospect-engine actions are blocked on the server. Queued demo/AI generation is not claimed; legacy prospect email sequences and automated prospect site building are paused. Existing records and pending jobs are retained.

Existing sales preview and checkout links remain valid according to their original expiry rules. Signed webhooks, server verification and the paid invitation/activation queue continue with their existing checks. An Owner can open a Client website draft linked to an existing sales order to view or reconcile that payment; the check reuses the original verification action and never initializes a charge. New Client website drafts retain the existing free handover flow; paid plans continue through the normal Business upgrade/billing routes.

No customer records, existing subscriptions, permissions, payment terms or registrar operations are changed. No live customers, messages or charges are created by local tests. The update is held locally until deployment is requested.
