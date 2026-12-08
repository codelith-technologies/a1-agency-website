# Phase 34B Progress

## Status

Phase 34B corrections and GitHub Pages admin-authentication build changes are implemented and locally validated on `phase-34b-public-backend-integration`. The repository contains uncommitted changes, including pre-existing implementation and documentation edits; they have been preserved. No remote Supabase settings or migrations were changed, and nothing was deployed, committed, pushed, or merged.

## Architecture and safeguards

- `apps/web` and `apps/admin` remain static-export applications; `apps/runtime-web` is the separate server-rendered application for live jobs and public API routes.
- The GitHub Pages website remains sample-only. It receives no Supabase client configuration, and no public live submissions or job publication are enabled through Pages.
- The admin Pages build receives only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Local builds can load these from the admin `.env.local`; CI fails with a clear configuration error when either is missing. Turbo hashes the relevant public environment variables and the Pages builds are forced to avoid stale cache output.
- The Pages build verifies admin login, navigation, and reset-password artifacts under the existing base path, checks the recovery URL, checks that the public website output does not contain admin Supabase configuration, and scans static output for privileged credentials.
- Configure the Pages admin variables with the **development/demo** Supabase project's URL and publishable key only. No service-role key or other privileged credential may be included in static output.
- Staff can publish eligible jobs from the local admin dashboard. Publication remains guarded/default-off at the database layer, and the publication control is hidden in the GitHub Pages preview.
- Public applications remain private intake records pending staff review. Conversion requires explicit staff identity confirmation, is provenance-recorded, and reuses an existing candidate by NIC without overwriting it. A duplicate candidate/vacancy application is rejected and leaves the enquiry reviewed. An application received while its vacancy was open remains convertible after the vacancy closes or is archived; new submissions and direct staff application creation still require an eligible open vacancy.
- Public submission idempotency receipts bind keys to request fingerprints; changed request data cannot silently reuse a prior receipt. A separate service-role preparation RPC records the rate-limit attempt before the submission transaction, so later database failures still count. A successful retry replays its receipt without another slot. Rate limits remain bounded and use the trusted-client identity mechanism.
- Runtime feature flags revoke direct table-write privileges from `anon`, `authenticated`, and `service_role`; the service role retains read-only access. Activation remains limited to the database operator.
- Published vacancy edits revalidate required public fields and active country/category. Moving a closing date into the past and changing status to closed/archived remain allowed; archived vacancies remain editable.
- Activation permissions are restricted to the database operator; CV activation/upload remains blocked. Operational cleanup removes expired receipts and rate-limit counters only, preserving business records.
- Admin routes/navigation and password recovery retain their static-export compatibility and configured GitHub Pages base paths.

## Milestones

- [x] 34B.1 — Separate static/runtime architecture and build/start commands.
- [x] 34B.2 — Dynamic published-job reads and default-denied publication controls.
- [x] 34B.3 — Validated, idempotent public intake endpoints with default-off controls.
- [x] 34B.4 — Private document boundary retained; public CV collection remains disabled.
- [x] 34B.5 — Additive migration and SQL regression coverage for default ACLs, activation, publication edits, durable rate limiting, identity-confirmed conversion, duplicates, concurrent conversion, closure, cleanup, and provenance.
- [x] 34B.6 — Hosting, GitHub Pages preview configuration, and Supabase redirect requirements documented.
- [x] 34B.7 — Fresh Pages/runtime builds, static artifact checks, tests, type checks, and lint.

## Validation completed

- Admin and database regression suites (`node --test apps/admin/tests/*.test.mjs packages/database/tests/*.test.mjs`): 87 tests passed. `npm run test:web:runtime`: 8 tests passed.
- TypeScript checks passed for admin, runtime, web, database, types, and UI workspaces.
- The complete migration chain and `supabase/tests/phase34b_runtime_public_backend.sql` passed on a fresh disposable PostgreSQL 17 cluster. The test setup simulated Supabase-style default table/function grants to `service_role` before migrations; effective flag ACL and API-role function privileges passed.
- `supabase/tests/phase34b_conversion_concurrency.sql` passed against the migrated disposable cluster. It synchronized two requests on the same intake row and verified one creation plus one idempotent result, then removed its fixtures.
- The SQL suite also verified that failed submission processing retains its separately recorded rate-limit attempt, and that successful same-key retries do not consume a second slot.
- `npm audit` and `npm audit --omit=dev`: both reported 0 vulnerabilities.
- `npm run lint`: passed across all packages with no warnings after the PostCSS config correction.
- `git diff --check`: passed after removing the trailing blank lines from the pre-existing Phase 32 correction document.
- `npm run build`: passed.
- Fresh `npm run build:pages`: passed with the existing `/a1-agency-website` and `/a1-agency-website/admin` base paths; generated admin routes, Supabase config isolation, sample-only website output, and absence of privileged credentials were verified.
- `npm run build:web:runtime`: passed; public API and dynamic job routes built for the standalone runtime server.

## GitHub Pages setup and release instructions

1. In GitHub repository **Settings → Secrets and variables → Actions → Variables**, set:
   - `NEXT_PUBLIC_SUPABASE_URL` to the development/demo Supabase project URL.
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to that same project's publishable key.
2. In that development Supabase project, add this exact URL to **Authentication → URL Configuration → Redirect URLs**:
   `https://codelith-technologies.github.io/a1-agency-website/admin/reset-password`
   Keep the project's Site URL and other allowed redirect URLs appropriate to the development/demo environment.
3. When ready, the repository owner can run the existing GitHub Pages deployment workflow. The workflow/build has not been run against the GitHub-hosted variables and no deployment was performed in this task.

## Remaining external prerequisites

- The GitHub Actions repository variables and Supabase redirect allowlist must be configured by the repository/project owner. Actual hosted sign-in and password-recovery flows cannot be verified until those values are set and a deployment is made.
- Confirm that the configured URL/key pair belongs only to the development/demo Supabase project; this cannot be established from arbitrary public values in the repository.
- Runtime staging migration, privacy/legal approval, trusted-proxy configuration, scheduled retention operations, and production hosting remain external handoffs. Keep public submissions and job publication disabled until prerequisites are approved and exercised in staging.
- Keep public CV collection disabled until an approved private storage flow and malware-scanning service have been implemented and tested.
