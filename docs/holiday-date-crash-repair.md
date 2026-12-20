# Holiday Greetings date crash repair

## Cause confirmed

A read-only query against the configured production database confirmed that
Neon's PostgreSQL DATE parser returns JavaScript Date objects. The two saved
campaign dates were `2026-12-25` and `2027-01-01`. The previous conversion in
`campaignRow()` produced `Fri Dec 25` and `Fri Jan 01` respectively:

```ts
String(row.send_date).slice(0, 10)
```

The UI appended `T12:00:00+01:00` to those incomplete values and passed the
resulting invalid Date to `Intl.DateTimeFormat.format()`. Both cases reproduced
the production `RangeError: Invalid time value`. Earlier browser fixtures used
canonical date strings and therefore did not exercise the driver's Date objects.

## Fix

- `src/lib/holidays/store.ts`: the campaign listing selects
  `c.send_date::text AS canonical_send_date`; row conversion uses that explicit
  PostgreSQL calendar value rather than a locale-dependent Date string.
- `src/lib/holidays/model.ts`: a shared normalizer validates actual calendar
  dates, handles pg Date objects and ISO strings, and rejects null/malformed/
  impossible values safely. The fallback for pg Date objects follows the driver's
  local calendar constructor; it does not convert local midnight to UTC.
- Calendar-only display uses the canonical date without shifting it through a
  timezone. History timestamps remain instants and are displayed in Africa/Lagos.
- `src/components/mail/holiday-greetings.tsx`: saved dates are normalized before
  sorting/editing. Safe formatters display `Date not confirmed` or
  `Date unavailable` for missing/bad values instead of crashing the workspace.
- `src/lib/actions/holiday-actions.ts`: invalid optional history timestamps no
  longer throw during serialization of the admin response.

This is a read/display repair. No migration is required. Campaign dates,
approval/revision states, schedule, eligibility, sending windows, recipient
deduplication, billing and unrelated email features are unchanged.

## Verification

- The patched campaign listing was executed locally with read-only production
  queries. Both saved campaigns returned their correct canonical dates and
  readable labels. Fingerprints of campaigns, settings and holiday recipient
  history were unchanged before/after inspection.
- Existing Holiday Greetings tests passed: 8/8, using disposable PostgreSQL and
  mocked providers. No real greeting or administrator test email was sent.
- Date regressions passed: 8/8. They cover real Neon DATE parsing, ISO strings, null, invalid Date
  objects, malformed and impossible dates, and timezone boundaries.
- The actual Holiday Greetings component passed browser checks with saved
  campaigns and no campaigns, including Date/ISO/null/bad dates and invalid
  history timestamps. Checks ran at 1440px in Lagos, 390px in Los Angeles and
  320px in Tokyo, with no browser errors, overflow or external requests.
- TypeScript and the production build passed on Next.js 16.4.2; 601 pages were
  generated. Build credentials were removed, so prebuild skipped production
  database migrations. Targeted lint and `git diff --check` also passed.

Tests changed: `tests/holiday-dates.test.mjs`,
`tests/holiday-greetings.test.mjs` (new model import in its isolated loader), and
`tests/holiday-greetings.browser.cjs`.

Evidence is stored in `/workspace/exports/jktl-holiday-date-repair/`; browser
results are in
`/workspace/exports/holiday-greetings-browser/fixture-diIyzW/results.json`.

## Deployment status

Production deployment was authorized on 20 December 2026. Release status and
verification evidence are recorded in
`/workspace/exports/jktl-holiday-date-repair/`. Production read-only verification
establishes the source of the crash and correct patched data serialization.
Full authenticated production-page verification requires an administrator
session; unauthenticated sign-in redirects alone do not establish that result.
An authorized administrator should confirm both saved dates at
`/admin/emails/holidays` without using any greeting-send controls.
