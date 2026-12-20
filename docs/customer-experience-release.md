# Website images, customer feedback and holiday greetings

## Release status

Implemented in `jktl-business--`, based on `0f3ddcc`. Production release is
authorized; migrations 091–093 were applied atomically on 20 December 2026.
Deployment and preservation verification are recorded separately in
`/workspace/exports/jktl-customer-experience-release/`. No customer emails,
live uploads or payment transactions were created by testing or migration.
JKTL Main and independent customer repositories were not changed.

## Existing systems reused

- The template editor, website document/parser and ten shared website renderers.
- Vercel Blob, `image_uploads`, infrastructure storage counters and current plan entitlements.
- `business_reviews`, review moderation/consent, review audits and Help & Support.
- Admin → Emails, shared branded HTML/plain-text renderer, Resend, verified sender/Reply-To settings, email preferences, send history and `distribution_program_notices`.
- The existing daily sweep; `vercel.json` has no additional jobs.

## Device image uploads

`ImageUploadField` replaces image-address fields in the signed-in business
template editor. It supports choosing a device photo, clicking the current
photo to replace it, desktop drag/drop, crop shape, position, zoom, preview,
alternative text, reuse from the current website's image library and removal.
Existing text edits survive uploads. Saving/publishing is blocked while a photo
selection or upload is pending.

The browser accepts JPG/PNG/WebP up to 20 MB, crops/resizes to at most 2,400 px
and sends at most 3 MB. HEIC is not supported; users must export it as JPG.
The server independently checks actual bytes, dimensions, animation and size,
rotates EXIF orientation, strips metadata and creates WebP. It rejects files
over 3 MB, 12,000 px on either side or 40 megapixels before optimization.

Each asset belongs to the authenticated organization and exact primary/additional
website. Active owner/manager authorization is repeated during reservation and
finalization. Quota reservation and ledger insertion use one SQL statement;
finite website-plan limits remain enforced under simultaneous uploads.
Hosted filenames use random internal IDs; public website addresses are unaffected.

New uploads require **`BLOB_READ_WRITE_TOKEN`** in the server environment. It is
not bound in this workspace; production availability must be checked in Vercel.
There is no new base64-in-PostgreSQL fallback. Existing hosted/external and
previously saved inline photos remain readable. The older avatar/logo/product/
receipt upload helper now uses the same validation and atomic reservation rules.

Removing a picture removes its document reference; it does not destroy a ready
shared object or immediately free its storage quota. Ready objects stay in the
owner's library. Only failed/interrupted, server-generated upload keys are deleted
by bounded maintenance. Unknown PUT outcomes retain their reservation for at
least an hour. A lost database response after successful finalization never
causes deletion of a ready image. Unreferenced legacy inline ledger copies can
be reclaimed atomically; other tenants' references are protected.

Alternative text survives document serialization and all shared renderers.
An explicit empty image stays removed rather than falling back to a seeded hero
or profile logo. Existing undefined legacy fields retain their fallback behavior.
Coffee's editable craft photo now follows its gallery slot instead of matching
the current image URL.

Native uploads apply to the business-owned editor. Existing managed-draft,
partner and delegated-support forms retain their authorized image-address
editing; they do not acquire unrestricted tenant upload permissions.

## Customer feedback

Customers can open **Rate JKTL Business / Share Feedback** from dashboard help
and the persistent support controls, or visit `/business/feedback`.
The form accepts any rating from 1–5, original feedback and an optional category.
Feedback is private by default; public testimonial permission is separate.
Customers can see their history and withdraw public-use permission.

The existing 90-day submission window and rate limit remain. A successful live
website publication can trigger a dismissible invitation, subject to a 45-day
prompt cooldown and an atomic claim preventing multiple tabs from prompting.
No polling or mount-time review request was added. Checkout and demo flows do
not trigger it.

Admin → Reviews adds category, improvement status, internal notes, optimistic
revision protection, filters and aggregate trends. Improvement status is separate
from testimonial moderation. Original ratings and wording cannot be edited,
including through database updates. Authorized support links reuse the existing
case inbox; this implementation does not send unsolicited feedback replies.

## Holiday greetings

Admin → Emails → **Holiday Greetings** manages yearly campaign drafts, subjects,
messages, full desktop/mobile HTML and plain-text previews, eligibility counts,
approval, pause/cancel and provider results. Tests can be addressed only to the
current authorized administrator. Saving changes requires no redeployment.

- Christmas and New Year use fixed annual dates.
- Easter Sunday uses Gregorian computus.
- Eid al-Fitr and Eid al-Adha require an administrator-confirmed date for the
  selected year; no religious identity or estimated observance is inferred.
- Custom future occasions can be created in the same interface.
- Global sending and every campaign start **OFF**. Saving/enabling is distinct
  from explicit authorized approval. Editing invalidates approval.

Seasonal consent starts **OFF** for existing and new recipients. Customers can
enable it independently of marketing consent. Explicit marketing-off continues
to block advertisements and authorized outreach even if seasonal mail is on.
Token unsubscribe clears both optional consents. Greetings exclude advertising
and reuse the current sender, verified Reply-To, company footer and preference
link. Consent lookup failures suppress optional mail.

Recipients are eligible registered business owners, deduplicated by email across
organizations. Suppressed contacts, disabled/ineligible accounts, prospects and
unclaimed demonstrations are excluded. Eligibility, approval and date are checked
again immediately before sending.

The existing `0 7 * * *` daily sweep runs approximately **08:00 Africa/Lagos**;
Vercel's actual start time may vary. Configured times are limited to at or before
08:00, and same-day approval after that processing point is rejected. This is
daily processing, not an exact-minute scheduler.

Greetings run after billing, renewals and other existing work, with up to 20
seconds of remaining budget, 25 recipients per sweep and the existing provider
pacing. A mocked 21-recipient batch passes. Slow providers or essential workload
can defer recipients; larger audiences are not guaranteed completion in one
daily invocation. Results expose outstanding recipients. A securely authenticated
manual invocation of the existing daily cron can process another bounded batch
on the same day; there is no separate send-now control. Unsent greetings expire after the
holiday day rather than arriving late. No additional cron or paid service was
introduced.

The shared outbox has a durable unique occasion/year/recipient identity.
Provider-accepted, failed, unknown and suppressed outcomes are distinct.
Unknown submissions are not blindly retried. **Provider acceptance is not
confirmed inbox delivery.** Failure/unknown diagnosis requires administrator
review; this is deliberately not a bulk automatic retry mechanism.

## Migrations and deployment prerequisites

Apply the existing migration process **before serving the new code**:

1. `091_website_media.sql` extends the image ledger and reservation indexes.
2. `092_customer_feedback.sql` extends existing reviews and protects originals.
3. `093_holiday_greetings.sql` adds campaign/settings/audit records, seasonal
   consent and holiday fields in the existing shared mail queue.

All three are included in `scripts/prepare-website-templates.mjs`; disposable
PostgreSQL migration replay tests pass. No existing customer documents, payments,
subscriptions or reviews are overwritten. Migration 093 is also required by
ordinary shared-queue flushing because it references the new columns.

Before production activation, confirm the existing Blob token, Resend sender/
Reply-To configuration and daily cron authorization. After an authorized
deployment, perform a controlled owner upload/publish check and an admin-only
test email. Customer greetings still require their optional consent and explicit
campaign/global activation. These live checks were not performed here.

## Validation

- Production build passed on installed Next.js 16.4.2 with Webpack: 601 pages
  generated. Build environment excluded database/email/payment credentials.
- TypeScript passed.
- Changed-file ESLint passed with zero errors and four existing warnings.
  Full-repository lint remains at the prior 105 errors / 16 warnings.
- 89 targeted checks passed: SQL/prebuild replay, media authorization/quotas,
  feedback, mail branding/footer/preferences, lifecycle/deletion/restoration,
  saved previews, address guards, website billing/payment verification and
  WhatsApp readiness.
- Additional suites passed: 17 legacy-media cases, 8 holiday cases, 9 rendered
  image/document cases, and existing coffee/medical/template parity regressions.
  PostgreSQL was disposable; Blob, Resend and payment behavior were mocked.
- Feedback browser tests passed at 1440, 390 and 320 px, including negative and
  positive feedback, history, consent withdrawal and prompt cooldown behavior.
- Image-editor browser tests exercise device input, optimized large JPEGs,
  cropping, alt text, scoped library, errors, shared-image removal and drag/drop.
- Holiday admin browser tests exercise responsive previews, distinct approval,
  pause/cancel, custom occasions and verified Eid dates.
- `git diff --check` passed. No real customer email or payment was created.

Validation logs are in `/workspace/exports/jktl-customer-experience/`.
Browser harnesses exercise real controls/renderers with isolated server actions;
they do not establish production Gmail delivery or live Blob configuration.

## Files changed

```text
docs/customer-experience-release.md
docs/customer-feedback.md
migrations/091_website_media.sql
migrations/092_customer_feedback.sql
migrations/093_holiday_greetings.sql
scripts/prepare-website-templates.mjs
src/app/admin/(command)/emails/holidays/page.tsx
src/app/admin/(command)/emails/layout.tsx
src/app/admin/(command)/reviews/page.tsx
src/app/business/email-preferences/page.tsx
src/app/business/feedback/page.tsx
src/app/email-preferences/page.tsx
src/components/mail/holiday-greetings.tsx
src/components/support/customer-support.tsx
src/components/support/feedback-form.tsx
src/components/support/help-menu.tsx
src/components/support/review-manager.tsx
src/components/support/support-dock.tsx
src/components/support/website-fields.tsx
src/components/templates/BeautyFields.tsx
src/components/templates/BeautyWebsite.tsx
src/components/templates/CoffeeWebsite.tsx
src/components/templates/CosmeticsWebsite.tsx
src/components/templates/DressmakerWebsite.tsx
src/components/templates/JewelleryWebsite.tsx
src/components/templates/LegalWebsite.tsx
src/components/templates/MedicalStarterHome.tsx
src/components/templates/MedicalWebsite.tsx
src/components/templates/OccasionWebsite.tsx
src/components/templates/TattooWebsite.tsx
src/components/templates/TemplateEditor.tsx
src/components/templates/TemplateWebsite.tsx
src/components/website/image-upload-field.tsx
src/lib/actions/account-actions.ts
src/lib/actions/business-actions.ts
src/lib/actions/holiday-actions.ts
src/lib/actions/mail-admin-actions.ts
src/lib/actions/mail-preferences-actions.ts
src/lib/actions/product-actions.ts
src/lib/actions/review-actions.ts
src/lib/actions/sale-actions.ts
src/lib/actions/service-actions.ts
src/lib/actions/website-media-actions.ts
src/lib/blob.ts
src/lib/cron/daily-sweep.ts
src/lib/db/storage.ts
src/lib/distribution/notifications.ts
src/lib/email.ts
src/lib/holidays/delivery.ts
src/lib/holidays/model.ts
src/lib/holidays/render.ts
src/lib/holidays/service.ts
src/lib/holidays/store.ts
src/lib/mail/composed-delivery.ts
src/lib/mail/layout.ts
src/lib/mail/service.ts
src/lib/reviews/model.ts
src/lib/reviews/prompt.ts
src/lib/website-media/image.ts
src/lib/website-media/model.ts
src/lib/website-media/service.ts
src/lib/website-media/store.ts
src/lib/website-templates.ts
tests/coffee-template.test.mjs
tests/customer-feedback.browser.mjs
tests/email-footer.test.mjs
tests/fixtures/template-parity.mjs
tests/holiday-greetings.browser.cjs
tests/holiday-greetings.test.mjs
tests/legacy-media.test.mjs
tests/medical-template.test.mjs
tests/support-reviews.test.mjs
tests/website-address-save-guards.test.mjs
tests/website-image-document.test.mjs
tests/website-image-upload.browser.cjs
tests/website-media.test.mjs
tests/website-templates.test.mjs
```
