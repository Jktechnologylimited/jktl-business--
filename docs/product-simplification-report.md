# JKTL Business product simplification and website management

This document records the implementation review **before the release authorized on 19 December 2026**. References below to undeployed code or unapplied migrations describe that review point. The subsequent production release is verified separately. Independent custom-client repositories were not modified.

## 1. Audit summary

Business uses Next.js 16.4.2, React 19.2.8, TypeScript, Tailwind, Neon and the existing Paystack integration. Main's installed build reports Next.js 16.2.9; its package range remains unchanged. No dependency or framework upgrade was introduced.

Existing systems reused:

- Primary websites in `business_profiles`, additional websites in `business_websites`, and the shared hostname/alias registry.
- Shared template rendering, the existing editor and validated `WebsiteDocument` save operations.
- Client Websites drafts, persistent private previews, owner invitations and handover.
- Organization membership, private sessions, support, knowledge guides, billing and payment ledgers.
- Existing DeepSeek transport and chatbot quotas, accounting and retention.
- The existing daily cron sweep; no additional Vercel cron schedule was added.

Missing pieces were centralized AI switches, universal configurable WhatsApp contact, website deletion/recovery, and consistent removal of blank-template creation. There was no verified official Meta onboarding or inbound WhatsApp webhook implementation. The old unused WhatsApp helper delegated to SMS; that fallback is now blocked.

A read-only aggregate audit of the connected Business database found zero configured/enabled chatbots, zero paid website-plan accounts with enabled chatbots, no active receptionist contracts and disabled/unverified chatbot model settings. This is not a claim that JKTL has no paying customers: legacy infrastructure/custom-client subscriptions are separate. Two receptionist contracts were pending. External contractual promises and Vercel-only credentials cannot be established from these counts.

## 2. AI switches and customer navigation

The server owns these optional settings:

| Variable | Default |
| --- | --- |
| `ENABLE_AI_CHATBOT` | `false` |
| `ENABLE_AI_ASSISTANT` | `false` |
| `ENABLE_WHATSAPP_CLICK_TO_CHAT` | `true` |
| `ENABLE_WHATSAPP_AUTOMATION` | `false` |
| `ENABLE_WHATSAPP_AI` | `false` |

Missing or invalid paid-feature flags fail closed. WhatsApp AI requires chatbot, automation and WhatsApp-AI flags together. Public clients receive only approved booleans. `NEXT_PUBLIC_` flags cannot authorize model calls.

- Completion and streaming transports check the appropriate capability before fetching a provider, even if credentials exist.
- Disabled public chatbot session, message, lead and embed endpoints reject before tenant reads or model work. The external widget loader is inert while disabled.
- Customer chatbot navigation, direct management pages, template/website chat widgets and unavailable AI pricing promotion are suppressed. Ask AI becomes **Help & support**.
- Human support, guides and deterministic demo personalization remain available. Existing chatbot code, stored data, usage records, permissions and entitlements remain intact.
- Existing receptionist handling stays paused. Scheduled demo generation uses the same guarded provider availability; maintenance may retain/prune existing records or process already queued notices but makes no model call.
- Root capability configuration uses no cookies or request headers and does not turn public static pages into dynamic routes.

No new AI plan or mandatory add-on was created. Production environment changes require the normal deployment cycle, including regeneration of static UI output. Runtime server provider checks remain authoritative for costs.

## 3. Prepared templates and Main compatibility

Both available repositories now list prepared professional templates for new websites. Blank identifiers are rejected by new website/draft creation, onboarding selection and customer template selection. Pricing, homepage steps, landing-page entry links and setup guides no longer recommend a blank starting point.

Legacy blank definitions remain available to render and edit existing websites. Atomic saves permit an existing blank site to retain its current template, while blocking a new/prepared site from switching to a disabled blank identifier. Existing private previews and handovers remain supported. Legacy public detail routes retain their existing noindex policy and show a prepared-template alternative rather than a selection CTA.

Main changes are limited to this related catalogue, entry-point and copy compatibility. Its positioning, layout, photography and unrelated products were preserved.

## 4. Website lifecycle

From **Your websites → Website settings**, an active business owner can:

- **Unpublish** after confirmation. The site goes offline, remains editable and retains its address, content and subscription.
- **Delete** after typing its current name exactly. It immediately goes offline and enters **Recently Deleted** for 30 days.
- **Restore** before the recorded deadline. Identity, design, content and settings return as an **unpublished draft**; publication is a separate deliberate action.

Recently Deleted shows the former address, deletion date and WAT recovery deadline. Editors, saves, renames, public pages, aliases, booking resolution and public metrics reject deleted/purged sites. Removing the primary website does not disable additional sites or the organization account. Managed independent Custom projects keep their existing workspace and are not offered this template-site deletion flow.

Authorization is rechecked inside mutations. Database guards also prevent an older deployment from editing/publishing a deleted site or extending its recovery deadline. Late verified sales payments cannot republish a deleted website; the order goes to the existing review path.

The existing daily sweep processes at most 20 due websites per batch. Cleanup is atomic, retry-safe and idempotent. It erases the eligible template document/template identifier and strictly site-attributed visit events. It retains website tombstones, hostname reservations, aliases, financial records, registered-domain information, organization-shared business data, audit/handover records and potentially shared media. There is no verified site-only media ownership index, so raw uploads are conservatively retained rather than risking another website's assets.

Old addresses remain reserved indefinitely so previously shared URLs cannot show an unrelated business. Custom-domain ownership/configuration is retained; routing a removed customer's domain still reaches its unavailable-site route rather than the Business homepage. No registrar cancellation, refund or subscription cancellation occurs. Restoration verifies the current hostname reservation and remains unpublished; live DNS ownership was not revalidated during mocked testing.

## 5. Universal WhatsApp contact

**Your websites → WhatsApp & Chat** opens the existing editor section. Owners/managers with existing website-edit permissions can configure:

- The business's own WhatsApp number and site-level switch.
- Left/right placement, default message and optional contact-page button.
- Contextual service/product/appointment enquiries and response-hours/handoff notes.
- A button preview; settings are saved through the existing website document.

One shared renderer works across designs and Client Websites draft editing. It validates Nigerian/international numbers, encodes messages, uses actual website context, supports keyboard focus and mobile safe areas, and stays visible within long responsive preview frames. Existing explicitly configured salon WhatsApp numbers remain compatible. General account phone numbers and JKTL's corporate number are not silently substituted.

**Click-to-chat opens WhatsApp; it does not send a message or provide automated replies.** No model key, Meta credentials or paid messaging API is required. Appointment enquiries do not claim confirmed availability.

## 6. WhatsApp automation readiness and remaining integration

**Settings → WhatsApp setup** (`/business/settings/whatsapp`, linked from WhatsApp & Chat) provides owner-only setup requests, updates, withdrawal and re-request. Optional numeric Meta IDs are stored as unverified intent with revisions and audit history. No access tokens are accepted or stored. Requests do not prove number ownership or reserve another tenant's external number.

There is deliberately no connected/sending state. Flags alone cannot activate messaging, and the retained legacy transport cannot fall through to paid SMS. No outbound sender, webhook endpoint, AI responder or automatic booking was enabled.

Before live automation, complete official Meta onboarding/authorization, secure token exchange and storage, verified business-to-phone ownership, signed/idempotent webhooks, tenant conversation retention, consent/window/template enforcement, quotas and atomic spending limits, human handoff and controlled live validation. These are **not implemented or verified as a connected chatbot** in this release. Details: [WhatsApp readiness](WHATSAPP_AUTOMATION_READINESS.md).

## 7. Pricing, payments and domains

The five annual catalogue prices remain Free ₦0, Starter ₦50,000, Growth ₦150,000, Business ₦290,000 and Business Elite ₦590,000. Every monthly/yearly quote and non-promotional plan property was compared with the unchanged baseline. No billing amount, subscription record, entitlement limit or checkout architecture was changed.

JKTL subscription/domain payments remain separate from merchant customer invoice/payment collection. Existing invoice and domain records are retained on website deletion. Isolated commercial tests verify signed payment boundaries, amount/currency/identity checks, replay handling, activation, subscription renewals/cancellation/refunds, hostname redirects, handover and preview compatibility. No live charge, refund, email or external registration was created.

## 8. Migrations and rollout

- `088_website_lifecycle.sql`: additive lifecycle fields, due indexes, audit history, old-code write guards and a deleted-aware account-journey view.
- `090_whatsapp_connection_readiness.sql`: additive unverified setup-intent/audit tables only.

Both are tested using PostgreSQL-compatible isolated fixtures, including replay. Neither has been applied to production. The existing migration/prebuild mechanism will apply them when an authorized release is performed. Local builds explicitly removed database/provider credentials so prebuild could not mutate production.

The release review explicitly added both migrations to `scripts/prepare-website-templates.mjs`. Four SQL/release tests pass, including coverage of the complete deployment manifest and two atomic replays of its exact batch against an existing-schema fixture while preserving saved websites and an active Business subscription. This closes the gap between testing migration files individually and actually applying them during deployment.

No new secret is needed for basic WhatsApp or lifecycle management. Keep the five flags at the documented defaults for rollout. Before deployment, review any off-platform AI promises and keep the existing database backup/recovery procedures. Do not drop tombstones or lifecycle guards in a rollback; keeping them protects removed sites while older code serves traffic. No deployment or production configuration change was performed here.

## 9. Validation and known limitations

Detailed command logs and baseline comparisons are in `/workspace/exports/jktl-product-simplification/`. Final results are recorded in the accompanying validation summary. Browser fixtures use mocked mutations and make no production requests.

- Business and Main production builds pass (600 and 522 generated static pages respectively), with static marketing/template output retained and authenticated/lifecycle routes dynamic.
- TypeScript passes in both builds. Changed-file lint passes; existing warnings remain.
- Final focused tests: **85/85 passed**. Commercial/preview/payment regressions: **113/113 passed**. Additional capability/help tests: **19/19 passed**, with overlap against the focused set. Main SEO foundation checks: **4/4 passed**.
- Browser coverage checks deletion confirmations/cancel/Escape, errors/retries, expired/purged recovery, multiple websites, WhatsApp configuration and responsive previews at 1440/390/320 pixels, plus existing mobile dark mode. No browser errors or horizontal overflow were found.
- The full Business run initially reported **1,099 passed / 20 failed out of 1,119 checks**. Eight affected rendering/feature-gate fixtures were updated and pass in the final focused run. The remaining **12 failures (including the domain parent test)** were reproduced against an unchanged `HEAD` snapshot: seasonal-feature import stubs, long-slug outreach fixtures, company-finance assertions, an out-of-request preview fixture, domain webhook/transition fixtures, a route-discovery assertion and cross-repository pricing-description parity. The baseline subset reported 47 passed / 12 failed. These were not silently reported as passing or repaired by changing payment architecture; the full suite was not rerun after fixture corrections.
- Repository-wide lint still has unrelated legacy errors: Business reports 105 errors/16 warnings, mainly CommonJS test conventions plus an existing JSX escaping error; Main reports 4 errors/10 warnings in unchanged tenant/promotion/database files. All files changed for this work are checked separately.
- Live Meta automation, production migration application, live DNS/Paystack delivery and deployment remain unverified. No current production customer access has been changed.

Full paths: [changed files](product-simplification-files.md). AI enforcement details: [capability controls](product-ai-capabilities.md).
