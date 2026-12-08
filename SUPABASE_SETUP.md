# Supabase foundation

Phase 27 added the database and storage foundation. Phase 28 hardens staff
authentication, session handling, recovery, role-aware navigation, and RLS.
Both applications retain static export. Existing public-read/demo/error behavior
is preserved; full admin CRUD is not implemented.

## Create and configure a project

1. Create a Supabase project for development. Do not use production credentials
   for local testing.
2. Copy the project URL and publishable key from **Project Settings > API** into
   `apps/web/.env.local` and `apps/admin/.env.local`:

   ```text
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   ```

   The publishable key is browser-safe only because database and storage access
   is controlled by RLS. Never place a service-role key in either application.
3. Keep `.env.local` files untracked. `.env.example` files contain placeholders
   only.

## Apply migrations and seed development data

For a hosted **development** project, authenticate and link the intended project.
Replace the project-ref placeholder with its dashboard project ID, then review
the pending changes before applying them:

```powershell
npx supabase login
npx supabase link --project-ref your-project-ref
npx supabase db push --dry-run
npx supabase db push
```

`db push` applies `supabase/migrations/` without resetting the database. It does
not seed hosted projects by default. Never reset the hosted database as a setup
step. For a **separate disposable local instance**, Docker and a local Supabase
configuration are required; initialize once (`npx supabase init`), start it
(`npx supabase start`), then use `npx supabase db reset --local` only when replacing
all of its local data is intentional. The seed contains fictional draft jobs;
it does not create users or credentials.

The migration creates `public-media` and `recruitment-documents` as private
staff-controlled storage areas. Public delivery must use an explicitly approved
server or CDN workflow with signed URLs. File size is limited to 5 MB.
Public media permits JPEG, PNG, and WebP; recruitment documents permit PDF,
DOC, and DOCX. SVG uploads are disabled.

## Schema and access model

- `countries`, `job_categories`, and `jobs` hold normalized recruitment
  content. Jobs reference both country and category and use structured salary,
  age, vacancy, publication, and closing-date fields.
- `applicants`, `job_applications`, and `application_status_history` separate
  candidate identity, applications, and workflow history. Internal notes and
  documents are never public.
- `employer_requests` and `contact_messages` are staff-only.
- `reviews`, `events`, `announcements`, `faqs`, `team_members`, and
  `media_assets` expose only explicitly published content.
- `staff_profiles` maps `auth.users.id` to trusted roles:
  `owner`, `administrator`, `recruiter`, and `content_editor`.
- `audit_logs` is staff-only and has no anonymous insert policy.

Anonymous users can read only published content. There are deliberately no
anonymous insert policies for applications, contact messages, employer
requests, or content. Phase 34B adds server-only, validated intake RPCs for the
runtime application, contact, and employer endpoints; all corresponding
database flags default off. Public application submissions stay quarantined in
a private intake table until active recruitment staff review and convert them
into candidate and application records. Conversion requires explicit staff
confirmation that the submitted identity and NIC were verified. Reusing an
existing NIC reuses that candidate without overwriting their profile; if that
candidate already has an application for the vacancy, conversion is rejected
and the reviewed enquiry remains available for follow-up. Reapplication to the
same vacancy is not supported.

An application enquiry accepted while a vacancy was open remains eligible for
staff conversion if the vacancy closes or is archived before review. This
preserves an application already received; it does not permit new submissions
for a closed vacancy. Direct staff application creation and all new public
submissions continue to require an eligible, open vacancy.

The runtime records rate-limit attempts in a separate service-role RPC
transaction before attempting the write transaction. Therefore a later
database rejection still consumes one rate-limit slot. A successful retry with
the same idempotency key and request fingerprint replays its saved response
without consuming another slot. No public CV upload is supported.

`public.job_accepts_applications(job_row)` checks publication status and the
closing date. Runtime submission and staff application-creation workflows
enforce vacancy eligibility in the database; frontend deadline checks are not
an authorization boundary. Job publication is also default-off and requires
owner/administrator authorization plus complete, eligible job data.

The operator-only runtime feature function cannot be called by staff roles or
the public service role. Operational cleanup expires only rate-limit counters
and retry receipts; it deliberately does not delete applications, enquiries,
contact messages, or employer requests.

## Generate TypeScript types

After applying migrations, generate canonical database types from the linked
project:

```powershell
npx supabase gen types typescript --linked --schema public > packages/database/src/database.types.ts
```

Keep generated row types separate from the existing presentation models in
`packages/types`. Regenerate after schema changes instead of manually
maintaining a second database schema definition.

## Connection and security checks

The client factory is exported from `@a1/database` and returns `null` when
configuration is absent, so static GitHub Pages builds remain usable. Use
`createRequiredSupabaseBrowserClient()` only from a configured, supported
runtime; it throws explicitly when configuration is incomplete.

The GitHub Pages admin preview requires the Actions repository variables
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Set both
to the **development demonstration project only**. They are public browser
configuration, not credentials; never use a service-role key or production
project here. The Pages build injects these values into the admin bundle only.
The public website build deliberately receives neither value and remains a
sample-only preview. A Pages admin login does not enable public form submissions
or job publication.

Before any integration is enabled, verify with fictional data that anonymous
reads return published rows only, draft jobs and all applicant/application
rows are denied, anonymous inserts and private-bucket reads are denied, and a
staff user can perform only its permitted work.

## Create an authenticated staff account

Staff accounts are not created by the seed process. In Supabase:

1. Open **Authentication > Users** and create a user with a strong generated
   password.
2. Copy the created user's UUID.
3. Add their trusted database role without entering it in browser metadata:

   ```sql
   insert into public.staff_profiles (user_id, role, display_name, active)
   values ('00000000-0000-4000-8000-000000000000',
           'owner',
           'Development Owner',
           true);
   ```

   Replace the example UUID with the newly created Auth UUID locally; do not
   commit real identifiers or passwords. Bootstrap the first development account
   as `owner`. Further accounts can be `administrator`, `recruiter`, or
   `content_editor`. Only an active owner can manage staff profiles through RLS;
   administrators cannot assign roles or promote themselves. Ordinary active
   staff can read their own profile, not other staff profiles.
4. Open `http://localhost:3001/login`, sign in with the Supabase Auth email and
   password, and verify `/dashboard` loads.

The repository does not store staff passwords or identity secrets. Supabase
Auth passwords and staff-role values must be managed by an authorized project
owner.

## Password recovery

The static `/reset-password` route requests Supabase recovery email and handles
`PASSWORD_RECOVERY` before allowing an active, verified staff member to update
their password. It signs out after a successful update; recovery never grants a
staff role. A reloaded or expired recovery screen may require a fresh email link.

Configure the development and deployed Site URL and exact redirect allowlist in
Supabase Auth. Add these exact recovery redirect URLs:

- Local admin development: `http://localhost:3001/reset-password`
- GitHub Pages admin preview:
  `https://codelith-technologies.github.io/a1-agency-website/admin/reset-password`

Set the GitHub Pages callback in the **development** project's Auth URL
configuration. Do not use wildcard production redirect URLs. Configure an
approved email sender/SMTP provider, appropriate rate limits, and disable
public signups in the Supabase project if accounts are staff-only. Test
expired/reused links and email delivery before enabling recovery for staff. No
email was sent as part of implementation verification.

See [Supabase password recovery](https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail)
and [auth-state events](https://supabase.com/docs/reference/javascript/auth-onauthstatechange).

## Hosting and remaining work

GitHub Pages cannot run Next.js server actions, API handlers, middleware
authentication, or private signed-download operations. Jobs created after a
static deployment cannot automatically produce new `/jobs/[slug]` pages
without a rebuild or a server-capable routing architecture. Static assets and
RSC payloads are public, regardless of the client-side gate: never embed private
records in Server Components/build output. The obsolete marker-cookie middleware
and disabled login/logout API stubs were removed; `a1-admin-session` is not used
for authorization. Browser Supabase Auth validates identity and RLS enforces
data access. The UI rechecks on navigation, Auth events, focus, and every minute
while visible. RLS checks active staff status on each database request.

Server-enforced route access, HttpOnly server sessions, trusted submission
endpoints, public-media delivery, and privileged staff provisioning APIs require
server-capable hosting. Phase 34B's public endpoints are in the separate
`apps/runtime-web` server-rendered app and are not part of the GitHub Pages
build. The Pages admin is a development-project demonstration only: its workflow
injects only the two public Supabase variables into admin assets, keeps the
website sample-only, and does not expose job publication controls. Live
submissions and job publication must remain disabled for this static preview.
Do not apply the pending Phase 34B migration remotely until reviewed and
approved for a staging project. No provider migration is included. Browser
logout cannot revoke an already-issued access token instantly; it remains valid until expiry.
Deactivating the staff profile denies protected RLS operations immediately.
Already-downloaded data cannot be recalled. Use HTTPS and an appropriately short
JWT lifetime, and consider MFA and CSP before production.

See [Phase 28 permissions](./PHASE28_PERMISSIONS.md) and the
[Phase 28 verification report](./PHASE28_REPORT.md) for evidence and pending tests.
