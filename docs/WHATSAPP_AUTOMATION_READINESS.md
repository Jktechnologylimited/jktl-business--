# WhatsApp connection readiness

The existing application has per-website WhatsApp links, chatbot knowledge/handoff data and a Twilio `sendWhatsApp` helper. It does not have an official Meta WhatsApp Business Platform onboarding, credential exchange or inbound webhook integration. A Twilio helper is not a connected multi-tenant Meta account.

## Implemented

- Existing website WhatsApp settings link to `/business/settings/whatsapp`.
- Only a current, active organization owner can read, request, update, withdraw or re-request setup. Actions derive the tenant and user from the session; SQL rechecks membership when writing.
- Optional numeric Business Account and Phone Number IDs are stored as **unverified setup intent**. They are never treated as proof of ownership and do not reserve another tenant's phone number.
- States are `pending_setup` and `disconnected`; absent configuration displays `not_requested`. There is deliberately no `connected` or sending state.
- Requests have optimistic revision checks and a tenant-scoped audit of request/disconnect events. Withdrawal removes the saved identifiers; it does not alter an external Meta account or a website's separate click-to-chat settings.
- Forms reject credentials and accept no access tokens. There is no credential column, public sending endpoint, background sender or outbound provider request in this implementation.
- Server-derived automation flags are displayed honestly. Even if flags are enabled accidentally, `automationReadiness()` returns `canSendMessages: false` and `aiRepliesEnabled: false` until official integration is implemented and verified.
- The unused legacy Twilio WhatsApp helper also fails closed. It cannot fall through to SMS or send from an unverified business connection, even if the automation flag is enabled. Existing SMS functions are preserved.
- Migration `090_whatsapp_connection_readiness.sql` only adds request/audit tables and an index. It does not modify existing plans, bot settings, customer content or financial records. It is safe to replay.

## What works today

Website click-to-chat opens the merchant's own configured WhatsApp conversation. The customer must send the message in WhatsApp. This is independent of AI and is not automated chatbot functionality. Saving a setup request does not send anything or create a subscription or charge.

## Before any live automatic messaging

No live Meta contracts were supplied or authorized during this change. Do not enable a sender by interpreting a saved numeric ID as a connected account. Complete and validate all of the following against Meta's then-current official documentation:

1. App eligibility, required permissions, business authorization and official Embedded Signup/authorized onboarding.
2. Server-side token exchange, authorized business-to-phone ownership checks, revocation/reconnection, token lifecycle and encrypted credential storage using a dedicated production secret. Tokens must never enter these setup forms or the browser bundle.
3. Verified webhook challenge and raw-body signature validation, account-to-tenant resolution, event idempotency, bounded processing, rate limits and retention/access rules. **No WhatsApp webhook endpoint is registered by this change.**
4. Tenant opt-in/opt-out, messaging window and approved-template enforcement. No unsolicited bulk marketing.
5. Tenant quotas, explicit usage/cost limits and atomic reservation before provider work. Prices/units must come from verified provider configuration. No new mandatory AI subscription is introduced.
6. Rules and optional AI must use only that tenant's authorized published knowledge. Human handoff must be explicit. Appointment requests may be created only through the existing booking service; availability must be checked before any confirmation.
7. Read-only validation first, then explicitly authorized controlled live tests, including failure/timeout reconciliation and duplicate webhook behavior. No external tests were run in this task.

Only after these prerequisites should a reviewed migration introduce a verified connection state, credential storage, inbound conversations or sending entitlement. The current readiness feature does not claim those capabilities are complete.

## Verification

`node tests/whatsapp-readiness.test.mjs` checks input/credential rejection, flags remaining fail-closed, real PostgreSQL-compatible authorization, cross-tenant isolation, stale revision rejection, audited withdrawal/reconnection, migration replay and disabled-owner access using PGlite fixtures. It makes no live network calls.
