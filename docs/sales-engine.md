# Internal JKTL Sales Engine

**Current status:** the separate Sales Engine is disabled. The Owner starts in Client websites (`/admin/client-websites`) for preparation, previews, progress and handover. New Sales Engine actions, demo jobs and prospect outreach are paused. Existing customer checkout links, verified payment handling and paid invitation/activation jobs continue. The details below document the retained implementation.

Implementation prepared on 7 December 2026 (WAT). Consult GitHub/Vercel release history for current deployment status.

## Where it lives

**Team workspace → Sales Engine** (`/admin/prospects`) and **Outreach Queue** (`/admin/prospects/outreach`). Both views use the same lead records and actions. Executive Associates and Growth leads with lead access can prepare demonstrations and messages. Owners can grant preparation to Support, Affiliate Operations, Writers and Editors from Team permissions. Analysts remain read-only and cannot access this workspace. Executive Associates review and assign; the existing Owner role represents the Owner and retains exclusive external sales, negotiations, payment and closing controls. **Previous lead tools** (`?view=legacy`) remain owner-only. Main is unchanged.

The engine reuses Neon, the prospect registry, template renderer, client website handover, Paystack transport, website subscription ledger, email provider, rate limiter and daily maintenance route. There is no second application, database, repository, customer wallet, deployment per prospect, paid service dependency or new Vercel schedule.

## Daily workflow

1. Add a business or import an authorized CSV, up to 100 rows / 512 KB. Required headers: `businessName,category,country,city`. Optional: `state,address,phone,email,website,templateId`. Snake-case headers are accepted. Record the source and your permission to store/use it. Duplicates and identifiable existing customers are skipped.
2. Open a business, select its website template and click **Generate AI demo & preview**. This saves the current business details and template, runs one durable generation task and returns its preview. You do not need to operate the batch queue for an individual sale. All existing complete templates and editions are selectable. For CSV imports, choose a default template for rows without a templateId, then use **Open first imported business**. For larger batches, select leads, queue demonstrations, then **Process queue**. Requests claim at most three jobs at a time; the browser processes up to 100 tasks per run and stops requesting slices when hidden, unmounted or paused. A task is not necessarily one business: invitation and activation jobs also count. No automatic client polling is introduced.
3. Open the independent demonstration. Public demo URLs last 14 days, require an unguessable ID, and have noindex/no-store/no-referrer protection. **Replace expired link** rotates the ID, closing the old URL. Templates retain preview navigation, but payments, bookings, enquiries and external actions are disabled. No customer tenant exists at this stage.
4. Verify public contacts and record contact permission/evidence. Prepare and save the personalized message and priority, then **Submit for review**. The Executive Associate checks the business, demonstration, message, plan and permission evidence and selects **Approve & assign** to an active Owner. The Owner reserves the lead before copying the message, opening WhatsApp or calling; these tools never send automatically. **Confirm contact made** records the actual outreach once and suggests a three-day follow-up. WhatsApp requires explicit consent; permission-request-only contacts cannot use WhatsApp. Unknown permission and blocked markets disable all contact controls. Opt-outs take effect immediately, including on a reserved lead. Follow-up messages require a new preparation/review revision. See [Owner outreach](founder-outreach.md).
5. Confirm the authorized owner using a separate private email, record evidence, and review the services, photographs and facts with that business. This prepares an ordinary Client websites handover draft without sending an invitation. Changes can then be made using the existing website editor. Publishing a demo as an official site requires this explicit approval.
6. Choose the agreed annual website plan and create a payment link. A quote is read from `website-pricing.ts`: currently Starter ₦50,000/year, Growth ₦150,000/year, Business ₦290,000/year, Business Elite ₦590,000/year. The amount is snapshotted for that order. An unused quote can be closed and replaced; a checkout already started must be reconciled against its original reference.
7. The buyer accepts one-year prepaid terms and opens hosted Paystack checkout. The signed webhook or server-side verification checks the exact amount, NGN currency, order identity, plan, payer and transaction reference. A browser callback alone grants nothing.
8. Verified payment queues a secure owner invitation and activation. The existing invitation flow creates or uses the real customer's account only after secure acceptance. A new owner sets their own password; an existing owner signs in and selects a business they own. No password is emailed. The existing entitlement ledger receives one annual grant and only the claimed site is published. The lead becomes Converted. Existing paid plans are not overwritten.

## Discovery and content

Optional discovery uses the official **Google Places API (New)** `POST /v1/places:searchText`. Search country, state, city, industry/category, optional name and listed website presence. At most ten results are shown per provider page. No scraping or inferred email addresses are used.

Google listings are transient display results, not stored/imported lead records. Only Place IDs can be saved. Obtain independently authorized business details before importing leads. The screen displays the official Google Maps attribution and third-party attributions. The unmodified dark-gray 2x logo in `public/integrations/google-maps-attribution.png` comes from Google's official [attribution asset archive](https://developers.google.com/static/maps/documentation/images/Google_Maps_Attribution_Assets.zip).

References: [Text Search](https://developers.google.com/maps/documentation/places/web-service/text-search), [Places policies](https://developers.google.com/maps/documentation/places/web-service/policies). Check the provider account, enabled API, regional terms, credentials restrictions and billing before live use. No assumed provider prices are displayed.

Existing industry templates supply service structure, licensed existing imagery, typography, responsive layout and SEO fields. Missing/disabled AI falls back to these templates. The individual generation action requests DeepSeek assistance by default. It can personalize the headline, introduction, about section, feature/contact headings and text, and SEO title/description, plus non-financial message drafts. The existing template supplies the layout, actual service structure, photography and interactive preview. An unavailable provider, exhausted quota or rejected result produces a clearly labeled template fallback. **Personalize with AI** can upgrade that fallback later without changing a current preview URL. Expired previews receive a new ID during regeneration. Already completed AI generations are reused rather than billed repeatedly. The output schema excludes contacts, services, pricing, people, reviews, links and transactional controls. Copy is checked for unsupported numeric claims, markup and restricted claims; rejected/invalid output falls back to template copy. AI is not permitted to alter payment, pricing, demonstration disclaimer or secure onboarding messages. The shared Sales AI budget is atomically capped at 50 requests per WAT day. Private invitation/checkout capabilities are not sent to the model.

Qualification is an explainable 0–100 **rules-based** score with High/Medium/Low bands, using supplied website presence, category/template match, verified activity, contact completeness and operator-confirmed requirements. An outdated-website claim requires actual recorded evidence. Plan recommendations use confirmed features and seats, never assumed wealth. More advanced AI qualification is not implemented.

## Follow-ups and reporting

The operator's actual-sent record schedules the first reminder at 24 hours from first contact, then 72 hours, then seven days. A final follow-up stops the sequence. Permission-only contact does not schedule promotional follow-ups. These are reminders and drafts; no automated bulk WhatsApp or cold email sending is added.

The owner can edit the campaign's name, start date, 1–365-day duration and target (initially seven days / ₦590,000,000). Reports separate:

- Actual server-verified receipts less known processed refunds.
- Outstanding unpaid quotes and accepted order value (including paid orders); neither is treated as additional cash collected.
- Activated annual prepaid plan value; this is not an automatic-renewal mandate or guaranteed recurring revenue.
- Daily campaign receipts, trailing 7/30-day receipts, pipeline conversions, target gap and a simple projection based on observed daily receipts.
- API calls, reported tokens, estimated cost and calls with unknown cost.

All dates use Africa/Lagos. Receipt charts show the first 31 days if a campaign exceeds 31 days; totals cover the full configured campaign. Refund adjustments are shown against the original receipt, not as a separate cash-flow statement. Payment-processing fees, taxes and external costs are not inferred. This report is not a profit calculation or audited accounting statement.

## Payment, ownership and retry safeguards

- A unique order/reference, one open order per lead, provider transaction uniqueness and existing subscription/payment ledgers prevent duplicate grants.
- Paystack readiness is checked before sharing a checkout and before reserving it; a missing key cannot strand an untouched quote in initialization. Checkout reservation happens before the provider request. If initialization times out or returns an unexpected result, the original order stays in progress. **Reconcile payment** verifies that same reference; the system does not blindly initialize a second charge.
- Checkout links expire after seven days. Only untouched `issued` quotes can be closed and replaced. An initialized, expired or ambiguous checkout requires provider reconciliation; no reset-to-new-order shortcut is provided.
- Verified late/voided/unaccepted payments remain recorded with a manual-review hold. Refunds are idempotent by provider refund ID and adjust collected value. Refunds/disputes hold activation; no automatic customer refund or dispute decision is issued by this feature.
- Customer consent, owner approval, payer identity and secure invitation acceptance are checked again for activation. Active existing website/infrastructure subscriptions are preserved. A conflicting grant is retained for owner review rather than overwriting paid access.
- Paid website access lasts one year from verified payment and uses the existing renewal/expiry machinery. The checkout **does not enroll an automatic recurring Paystack subscription**. Separate domains, mailboxes and custom work require their normal agreement/checkout.
- Email invitation retries retain the existing delivery state machine. An uncertain delivery is not blindly resent; inspect email history and use Client websites to revoke/reissue safely.
- The engine does not attach an external website by crawling supplied URLs, fetch user-controlled domains, activate domain purchases or run the AI receptionist.

## Database and configuration

Apply the existing platform migrations in order, including pending `082_client_website_drafts.sql`, then `083_sales_engine.sql`. The standard prebuild migration list includes both. Migration 083 is additive and does not edit existing customer records or prices. It adds Sales campaign/lead/demo/job/order/refund/event/API usage/AI budget/Place-ID tables and indexes; it does not create a new database.

Do not run production migrations just to validate local changes. Local tests execute the complete migration chain in disposable PGlite PostgreSQL and rerun 083 to check idempotency.

| Variable | Use |
| --- | --- |
| `DATABASE_URL` | Existing Business Neon database; required after deployment. |
| `NEXT_PUBLIC_APP_URL` | Existing public Business origin; keep `https://business.jktl.com.ng` in production so preview, checkout and invitation links use the right host. |
| `PAYSTACK_SECRET_KEY` | Existing server-only Paystack binding; required for checkout and webhook verification. |
| `RESEND_API_KEY` and existing verified sender settings | Existing secure owner invitations. |
| `CRON_SECRET` | Existing protected daily maintenance route; no new schedule. |
| `DEEPSEEK_API_KEY` | Optional existing AI transport; template generation works without it. |
| `GOOGLE_PLACES_API_KEY` | Optional server-only Places API (New) key; never `NEXT_PUBLIC_`. |
| `GOOGLE_PLACES_SEARCH_ESTIMATE_KOBO` | Optional verified local per-search cost assumption in integer NGN kobo. Blank means unknown. |

The current runtime has production DB/email bindings but no Paystack, Places or DeepSeek bindings. These production bindings were removed from build/test server processes; no live customer data was read or written for this feature.

Keep the existing Paystack webhook at `/api/webhooks/paystack` and include `charge.success`, processed refund and dispute notifications supported by the existing account. Its signature is checked before the Sales handler, which has its own atomic payment processing before acknowledgement. Existing payment handlers remain in place.

Individual generation saves the exact selected template and uses the same durable job/lease mechanism, targeted to that business and demo task only. A lead-version check prevents copy from committing over concurrent business edits or owner approval. Jobs use PostgreSQL leases, `FOR UPDATE SKIP LOCKED`, a two-minute lease, at most three automatic attempts and a five-minute backoff. An owner can explicitly resume a failed individual demo after reviewing its details. Processing slices start with a 20-second budget, checking remaining time between tasks; an individual provider call may extend beyond that budget but remains subject to its existing transport timeout. The existing `/api/cron/daily` tries at most three Sales tasks within its remaining budget. This is a fallback, not unattended throughput of 100 demos/day. Owner-initiated processing is needed for larger batches. The existing invitation caps (20/day per owner and three/hour per draft) remain enforced; they must be reviewed before expecting 100 daily handovers.

## Remaining scope and live validation

The seven-step core sale is implemented and tested from authorized manual/CSV import to selected-template AI personalization, unlisted preview, WhatsApp draft, annual payment and owner-authorized activation. Both payment-before-acceptance and acceptance-before-payment are supported. Review scope includes those first-priority capabilities, plus deterministic qualification, bounded batch jobs, follow-up reminders, secure paid handover and basic reporting. Advanced AI qualification, affiliate sales assignment, sophisticated forecasting and guaranteed unattended high-volume processing remain later-phase work.

Before a separately authorized production release, review/apply migrations, confirm provider bindings and webhook delivery, check country rules and consent evidence, and run a controlled end-to-end test with safe recipients and Paystack test credentials. No live charge, live invitation, discovery request, model call, registrar purchase or production migration was performed during this implementation. Implementation validation itself did not deploy to production; release status is recorded separately in GitHub/Vercel.
