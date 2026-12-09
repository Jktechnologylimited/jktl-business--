# Outreach Queue

**Current status:** the separate Sales Engine is disabled. The Owner starts in Client websites (`/admin/client-websites`) for preparation, previews, progress and handover. New Sales Engine actions, demo jobs and prospect outreach are paused. Existing customer checkout links, verified payment handling and paid invitation/activation jobs continue. The details below document the retained implementation.

This extends Sales Engine in JKTL Business; it adds no separate CRM, service,
customer database, deployment, paid provider or automatic outreach schedule.
Deployment is not part of this change. Additive migration
`084_founder_outreach.sql` is included in the existing deployment migration runner.
No production records or emails are changed by local testing.

## Access

- **Owner:** all leads, review, assignment, reserved
  external contact, negotiations, payment links and closing.
- **Executive Associate:** preparation, all-lead review, approval and assignment
  to active owners. No external contact, payment operations or company revenue.
- **Growth & Gaming:** preparation on their own leads while `growth_leads` is
  enabled. Revoking it prevents queued generation too.
- **Support, Affiliate Operations, Writers, Editors:** optional preparation
  checkbox in the existing Team manager. They see their own created/prepared
  leads. Changes to editorial permissions preserve this separate grant.
- **Analysts and customers:** no sales preparation or review access.

Every page and action checks its capability. Database mutations, reads and jobs
also check current access, ownership/assignment and review state. Non-owners
receive no company receipts, API cost reports, private handover owner email or
payment reference from the Sales Engine page payload.

## Workflow

1. Sales Engine: manually add authorized business details or import CSV. Google
   Places remains optional, with the existing attribution and usage constraints.
2. Qualify the business, choose an existing template, generate its AI-assisted
   demonstration (template fallback if unavailable), verify details and record
   contact permission/evidence. Import/review never implies consent.
3. Generate or edit the personalized sales message, choose priority and save it.
   Submit the saved message and a current private demo for review.
4. The Executive Associate opens **Outreach Queue**, checks the complete
   lead and approves/assigns an active Owner, or returns it with a reason.
   Submitted/approved copy is locked. Returning for changes or follow-up creates
   another revision; the new revision requires approval.
5. The assigned Owner reserves outreach and uses Copy, WhatsApp or Call.
   WhatsApp requires explicit consent; a permitted permission request can only
   use Copy/Call in a market allowing that request. All checks run again when a
   tool opens. The Owner confirms actual contact, records notes and chooses
   a follow-up date (WAT). Nothing automatically sends a WhatsApp message or calls.
6. Existing owner authorization, annual quote, verified payment, secure owner
   invitation and website activation continue unchanged. Manual changes cannot
   mark a lead Converted. No live charges or invitations are used in tests.

Statuses: Preparing, Awaiting Review, Ready for Outreach, Contacted, Interested,
Payment Pending, Converted, Declined. The existing commercial stages remain
available; payment/activation/refund updates synchronize the queue status.

The queue is paginated (25 leads), filterable by status, search, location and
category, and shows priority, preparer, assigned Owner and follow-up dates.
Opening a lead shows its contacts, demonstration, saved message, plan, permission,
payment link, review record and notes. Preparation details collapse in queue view.

## Duplicate and ambiguous outreach

- Existing import deduplication still excludes duplicate prospects and identifiable
  customers. Contact reservations are atomic and bound to a reviewed revision,
  the assigned Owner and current contact permission.
- One attempt per message revision and idempotent confirmation prevent repeated
  clicks or competing sessions from recording multiple contacts.
- Hashed business/location, phone and email keys prevent contacting the same
  contact through differently named lead records. Conflicting claims roll back
  all their contact keys. Resolve genuine duplicate lead records before outreach;
  do not create a fresh lead to bypass contact history or an opt-out.
- An unopened reservation expires in 15 minutes. Once any contact tool has been
  opened, the attempt remains unresolved until the Owner records its actual
  outcome; expiry never automatically repeats a possibly sent communication.
- Release is an explicit confirmation that no contact was made, with a required
  explanation and audit event. Confirmed contact cannot be released for retry.
- Manual copy/paste or communication outside JKTL cannot be technically prevented;
  the queue records and gates the supported workflow rather than claiming to
  detect an external WhatsApp send or completed phone call.

## Validation

`tests/sales-engine.test.mjs` exercises the real migration/SQL with local PGlite
and mocked AI/payment/email providers, including the full team-prepared sale.
`tests/sales-engine.browser.cjs` renders the real React components at desktop and
mobile widths with explicit mock actions. No production database, delivery or
payment provider is used for these tests.
