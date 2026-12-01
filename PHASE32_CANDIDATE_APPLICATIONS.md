# Phase 32 — Candidate and application management

Implemented on `phase-32-applicant-management`, 1 December 2026. Local implementation and the checks below are complete. Hosted Supabase acceptance and full browser acceptance remain pending. No commit, push, merge, remote migration or deployment was performed. Phase 33 was not started.

## Implementation and workflows

- `/applicants`: runtime application listing, plus an All candidates tab that includes independently registered candidates. Lists return 25 records per page, total counts, masked NICs, and loading/error/empty states. Search by name, reference or exact NIC; application filters support status, vacancy title and destination name. Clear filters and error retry are available. Search terms are passed in POST RPC bodies, never navigation URLs.
- `/applicants/new`: register identity only, without needing a published vacancy. Name, NIC and phone are required; email is optional. NIC lookup and duplicate-registration errors offer a link to inspect the existing candidate. There is no upsert or silent replacement of existing contact data.
- `/applicants/candidate?id=UUID`: view and correct candidate identity/contact details, inspect linked applications, and create an application for an eligible published vacancy. Saving corrections requires explicit confirmation that the candidate's details were verified. NIC corrections remain subject to normalized uniqueness.
- `/applicants/detail?id=UUID`: candidate/contact information, vacancy/destination, submission date, consent, professional details, notes, status controls and paginated immutable history. Missing/invalid IDs and unavailable records have explicit error states.
- Dashboard: authorized runtime counts for registered candidates, total applications, APPLIED, SHORTLISTED, SELECTED and DEPARTED applications. Application counts are labelled as applications, not unique people. Retrieval failures show unavailable/retry, not zero.

All recruitment reads are browser runtime operations behind the existing AdminShell. RLS and database grants remain authoritative. Static detail routes use query UUIDs and Suspense; no private record is fetched during static generation. Existing navy/gold form, table, badge, button and navigation components are reused.

Registration and application creation are intentionally separate committed operations. A registered candidate without an application is a valid record, not a failed partial application. Application creation is one database INSERT; vacancy validation, initial status, reference generation and initial history all occur in the same transaction. There is no combined identity/application browser workflow requiring cross-request rollback.

## Schema mapping and validation

| Record | Stored fields |
| --- | --- |
| `applicants` | `full_name`, `nic`, `phone`, nullable `email`; existing UUID and timestamps |
| `job_applications` | Existing `applicant_id`, `job_id`, `date_of_birth`, `district`, `address`, `whatsapp`, `current_occupation`, `years_of_experience`, `highest_qualification`, `professional_qualifications`, `relevant_skills`, `driving_licence`, `overseas_experience`, `privacy_consent` |
| Recruitment administration | Existing `status`, `recruiter_notes`, database-generated `reference`, `submitted_at`, `updated_at` |
| `application_status_history` | Existing application ID, previous/new status, authenticated actor ID, optional note and timestamp |
| Documents | Existing `cv_storage_path` can be inspected for availability; creating/changing associations is blocked |

No additional applicant/application tables or passport workflow were introduced. Existing optional `gender` is unchanged and is not collected by the new internal form. Experience remains text to match the existing database schema.

Shared schemas trim names, uppercase/trim NICs, validate the old nine-digit-plus-V/X and new twelve-digit NIC formats, normalize supported phone separators, and validate optional email. They do not convert an old NIC into a new NIC or infer identity equivalence. Supported phone syntax is a local ten-digit number beginning with zero, or an international `+` number of 8–15 digits. Database triggers independently validate essential fields, consent, dates and field lengths.

Public form validation uses the shared `publicApplicationSchema`, derived from the internal candidate/application field schemas, so name, NIC, phone, email, date, WhatsApp, consent and field-length rules stay aligned. `mapPublicApplicationFields` validates and maps the public form into candidate and application database columns without inventing candidate/job IDs, references or status. The form remains a local demo and does not call this mapper or write data. A server must resolve a real job UUID; demo slugs/references are not database IDs.

## Duplicates, concurrency and consent

The existing NIC constraint is supplemented with a unique index on `upper(btrim(nic))`. One application per candidate/vacancy pair is enforced by a unique index, including under concurrent inserts. Different vacancies may have separate applications for the same candidate. Reapplication to the same vacancy is not implemented; any future exception needs an explicit agency decision. Migration fails on conflicting legacy records rather than silently merging them.

Candidate edits, application edits/notes and status changes match the last `updated_at`. No-match updates produce a conflict/missing-record error rather than success. Successful saves retain the returned timestamp. Application and candidate update triggers use `clock_timestamp()` so multiple writes in a transaction still advance concurrency tokens. Separate status changes preserve unsaved application fields and notes. Database uniqueness is the final safeguard after a timed-out creation or duplicate submission.

Application consent starts unchecked and must be affirmatively recorded from consent genuinely obtained. SQL rejects false/missing consent. Consent and application/candidate association cannot be rewritten through subsequent application updates. Registration is an independent identity workflow; before real collection the agency must approve its processing basis and notice. Production should add approved consent provenance, who obtained it, when/how it was obtained, and privacy-notice version fields. No legal compliance claim is made.

## Status and history

| Database value | Staff label |
| --- | --- |
| `APPLIED` | Applied |
| `REVIEWED` | Reviewed |
| `SHORTLISTED` | Shortlisted |
| `INTERVIEW_SCHEDULED` | Interview Scheduled |
| `INTERVIEWED` | Interviewed |
| `SELECTED` | Selected |
| `DOCUMENT_PROCESSING` | Document Processing |
| `MEDICAL` | Medical |
| `VISA_PROCESSING` | Visa Processing |
| `READY_FOR_DEPARTURE` | Ready for Departure |
| `DEPARTED` | Departed |
| `REJECTED` | Rejected |
| `WITHDRAWN` | Withdrawn |

Creation must start at APPLIED. All status changes require an explicit UI confirmation and can include a reason. No unapproved transition graph or automatic progression was invented.

`recruitment_set_status` is SECURITY INVOKER, verifies the caller's trusted active staff role, applies the concurrency predicate and sets a transaction-local reason. A trigger appends initial history and every actual status change, including direct authorized table updates. A failed history insertion rolls back the status operation. Unchanged status and notes-only updates do not create misleading history rows.

The history trigger alone uses SECURITY DEFINER because browser INSERT privileges on history are revoked. It has an empty search path, fully qualified table/auth references, explicit authenticated role verification and no direct execution grant to public/anonymous/authenticated roles. Actor/status values come from auth and trigger state, not browser-supplied history data. The browser has SELECT-only history access under recruitment RLS.

## Authorization, lifecycle and privacy

Owner, administrator and recruiter can manage recruitment. Content editor, anonymous, inactive staff and authenticated users without a staff profile cannot access protected recruitment records or RPCs. Administrators cannot promote their own role. No service credentials, anonymous recruitment policy, public note response or public CV URL was added.

Normal staff DELETE grants on candidates and applications are revoked. History INSERT/UPDATE/DELETE grants are revoked. A future customer-approved retention/deletion process must define retention periods, authorized operators, identity verification, legal holds, auditability, document erasure and backup treatment. There is no hard-delete management UI.

The existing AdminShell and unsaved-warning hook were not changed. Forms use in-memory React Hook Form state, dirty warnings and explicit save operations. Routine background verification preserves mounting; identity/role changes and access revocation retain the existing concealment/unmount behavior. Candidate information is not written to localStorage/sessionStorage. Browser Back warnings remain limited by the existing hook/browser support; refresh and intercepted link navigation are covered.

## CV security and remaining public/server work

CV collection AND downloads are intentionally unavailable. The private `recruitment-documents` bucket remains private; its broad browser access policy is removed. Application triggers prevent new/changed CV associations. Helpers validate PDF/DOC/DOCX extension/MIME agreement and a 1-byte–5-MB size range. Opaque storage paths use application UUID plus a cryptographically random UUID. Metadata checks alone do not validate file content.

`RecruitmentDocumentService` is an interface for future server integration, not an enabled upload/download service. Before enabling it, implement server file signature/content validation, malware quarantine/scanning, authorization and application/path association verification, retention controls and tested short-lived signed downloads (recommended maximum 60 seconds). Never use public URLs or let the browser supply a trusted storage association.

The public form remains a local demonstration with truthful validation-only confirmation. Nothing is submitted or stored. Before real public submission, the hosting partner must provide server runtime integration with shared validation/mapping, request/file size limits, abuse protection/rate limits, transactional creation, eligible-job checks, duplicate/idempotency handling, private file processing and truthful persistence responses. There are no pretend GitHub Pages API endpoints.

The Phase 29 publication guard remains unchanged. Eligibility additionally checks publication time and positive vacancy count, with closing date interpreted in Asia/Colombo. Application insertion locks the job against concurrent closure edits. No hosted publication guard was disabled. Dynamic public routing, hosting, workflow configuration, DNS and environment secrets were not changed.

## Migration and application instructions

New migration: `supabase/migrations/20261201045624_phase32_candidate_applications.sql`, generated with the Supabase CLI. It adds validation/history triggers, bounded masked search/lookup/stats/eligible-job RPCs, uniqueness/history indexes, tighter document/deletion/history permissions and stronger vacancy eligibility. All previous migrations, including the Phase 29 END IF correction, are unchanged.

Before applying to `a-one-recruitment-dev` (`oepbrhhidqztljqmsiwc`), review the migration and verify the target project. Review legacy data compatibility without printing personal values:

```sql
select count(*) as conflicting_identity_groups from (
  select 1 from public.applicants group by upper(btrim(nic)) having count(*) > 1
) conflicts;
select count(*) as duplicate_application_groups from (
  select 1 from public.job_applications group by applicant_id, job_id having count(*) > 1
) conflicts;
```

Resolve any conflicts through an approved identity review, not automatic deletion. Back up the target appropriately and plan for index-building locks. Existing application rows are not rewritten; rows missing newly required fields will need correction before editing.

An authorized operator can inspect `npx supabase db push --help`, run `npx supabase db push --remote=oepbrhhidqztljqmsiwc --skip-vault --dry-run` against the verified development project, confirm that only this new migration is pending, and then explicitly run `npx supabase db push --remote=oepbrhhidqztljqmsiwc --skip-vault`. The current CLI defaults to local, so the explicit remote selector matters; skip-vault preserves secrets. These remote commands were NOT executed during implementation. Apply the migration before releasing this UI. Run fictional hosted acceptance tests afterwards; never enable job publication just to create hosted test fixtures.

## Verification performed

| Check | Actual result |
| --- | --- |
| Existing and new Node tests | 75 passed, 0 failed: 57 existing + 14 shared schema/repository tests + 4 form component tests |
| Phase 32 real PostgreSQL regression | 63 assertions passed on fresh local PostgreSQL 17; fictional fixtures rolled back |
| Phase 28 SQL authorization regression | Passed against the final migrated local schema |
| All six migrations | Applied successfully to disposable PostgreSQL 17 |
| `npm run build:web -- --force` | Passed, zero Turbo cache hits |
| `npm run build:admin -- --force` | Passed, zero Turbo cache hits; includes both new detail routes |
| `TURBO_FORCE=true npm run build:pages` | Passed, both apps rebuilt; assembled `dist/` |
| Admin TypeScript and database TypeScript | Passed; web/admin build TypeScript also passed |
| Targeted applicant source/test ESLint | Passed with 0 errors |
| Full web lint | 0 errors, 1 existing image warning |
| Full admin lint | 7 pre-existing errors, 14 existing warnings; no new errors/warnings |
| `npm audit` and `npm audit --omit=dev` | Both 0 vulnerabilities after compatible `cross-spawn` 7.0.6 → 7.1.2 update |
| Static output scan | 1,110 text assets checked across web/admin exports and dist; no recruitment fixture data or privileged credential patterns |
| `git diff --check` | Passed |

Admin lint errors remain in ReviewsClient (3 explicit-any errors), ReviewModal (1), TeamMemberModal (1), and the two existing UI index files (require imports). No unrelated lint cleanup was performed. Only the cross-spawn lockfile entry changed; earlier Next.js/Zod/security dependency updates remain intact. The original audit found a new critical development-only cross-spawn advisory; production audit was already clean. No forced audit fix was used.

Unit/mocked tests exercise schema normalization, phone/email/consent/date validation, field allowlists, no identity upsert, duplicate errors, POST search parameters, detail/history queries, notes/status concurrency, safe failure responses and CV metadata/path helpers. Component tests use jsdom and actual React Hook Form with mocked persistence; they verify failed-save preservation, duplicate-submit prevention, save/reset, duplicate navigation, explicit edit confirmation, returned timestamps and preservation of unsaved notes across parent/status rerenders. Existing AdminShell tests cover polling, focus, visibility, token refresh, transient failure/retry, logout, identity changes and revocation.

SQL tests were rerun against a fresh disposable local PostgreSQL 17 instance on port 55433, with minimal Auth UID/role and Storage table scaffolding. This is real SQL/RLS/trigger/grant execution, not a full Supabase stack. Docker was unavailable. All 63 Phase 32 assertions passed and the test transaction rolled back. The migration and regression suite ran with the Phase 29 publication guard enabled; no hosted database was contacted. The temporary server is stopped after the run. The older `tmp/phase32-pg/` cluster was later removed after confirming it was stopped; SQL scripts and text regression outputs remain.

To reproduce SQL tests, create a fresh disposable local PostgreSQL cluster and database named `phase32_test`; apply `supabase/tests/phase32_local_bootstrap.sql`, migrations through Phase 28, `supabase/tests/phase32_job_fixtures.sql`, then the Phase 29 and Phase 32 migrations, and finally `supabase/tests/phase32_recruitment.sql`, each with `psql -v ON_ERROR_STOP=1`. The bootstrap creates cluster roles and must only run on an isolated instance. The fixture script seeds fictional jobs before the Phase 29 guard is installed; the regression suite verifies that guard is enabled and does not disable it. Never run fixture/bootstrap scripts on hosted Supabase.

Reproduce application checks:

```text
node --test packages/database/tests/*.test.mjs apps/admin/tests/*.test.mjs
npx tsc --noEmit -p apps/admin/tsconfig.json
npx tsc --noEmit -p packages/database/tsconfig.json
npm run build:web -- --force
npm run build:admin -- --force
npm run build:pages
node scripts/check-recruitment-static.mjs apps/admin/out apps/web/out dist
npm audit
npm audit --omit=dev
```

Use `TURBO_FORCE=true` in the shell environment for the Pages command when reproducing uncached validation. The static scan is a fixture/credential-pattern regression check, not proof against every possible secret or dataset.

## Pending acceptance and delivery blockers

Hosted migration application and actual browser-to-Supabase persistence remain pending: PostgREST JSON/relation responses, GoTrue sessions, deployed role grants/RLS and network failure behavior need end-to-end verification with fictional accounts/records. Full browser visual/responsive testing, two-tab races, actual signed-out/revoked sessions and storage endpoint denials were not executed. SQL tests verify stale timestamp conflicts and constraints but are not simultaneous multi-connection race tests. No hosted Supabase tests were performed.

Internal Phase 32 is ready for review and controlled development integration after the migration. Final customer acceptance depends on those hosted/browser checks and the agency's consent/retention decisions. Public recruitment is NOT production-ready: server hosting/dynamic public job routing, public submission controls and secure CV processing remain blocked. Phase 33 may be planned after review, but has not been implemented or begun.

## File inventory

Created:

- `PHASE32_CANDIDATE_APPLICATIONS.md`
- `packages/database/src/applicants.ts`
- `packages/database/src/recruitment-schemas.ts`
- `packages/database/tests/applicants.test.mjs`
- `apps/admin/src/app/applicants/candidate/page.tsx`
- `apps/admin/src/app/applicants/detail/page.tsx`
- `apps/admin/src/components/admin/applicants/ApplicationsList.tsx`
- `apps/admin/src/components/admin/applicants/CandidateForm.tsx`
- `apps/admin/src/components/admin/applicants/CandidateDetail.tsx`
- `apps/admin/src/components/admin/applicants/ApplicationForm.tsx`
- `apps/admin/src/components/admin/applicants/ApplicationDetail.tsx`
- `apps/admin/src/components/admin/applicants/RecruitmentShared.tsx`
- `apps/admin/src/components/admin/applicants/RecruitmentStats.tsx`
- `apps/admin/tests/CandidateForm.test.mjs`
- `supabase/migrations/20261201045624_phase32_candidate_applications.sql`
- `supabase/tests/phase32_recruitment.sql`
- `supabase/tests/phase32_job_fixtures.sql`
- `supabase/tests/phase32_local_bootstrap.sql`
- `scripts/check-recruitment-static.mjs`

Modified:

- `apps/admin/src/app/applicants/page.tsx`
- `apps/admin/src/app/applicants/new/page.tsx`
- `apps/admin/src/app/dashboard/page.tsx`
- `apps/web/src/components/forms/ApplicationForm.tsx`
- `packages/database/src/index.ts`
- `supabase/tests/phase28_authorization.sql`
- `package-lock.json`
