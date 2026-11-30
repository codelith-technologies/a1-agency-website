# Phase 31: Live Job Publishing Status

## Hosting blocker

Phase 31 runtime publishing is blocked on server-capable hosting integration. The current Phase 31 branch still has `output: "export"` in both app configurations. The deployment workflow runs `npm run build:pages`, which exports the web and admin apps and deploys their static files to GitHub Pages. A static export cannot serve request-time `/jobs/[slug]` routes for database slugs that were unknown at build time.

The Phase 29 job detail and application routes still use `generateStaticParams()` with the local sample dataset. The admin dashboard correctly states that database publication is blocked. The Phase 29 `guard_job_publication` trigger remains in place and was not changed.

## Safe preparation in this phase

- The shared public jobs reader now requires `status = 'published'` and `published_at <= now()` for both list and by-slug queries.
- The by-slug reader selects only job content and country/category display fields; it does not select applicant, audit, or recruiter-note data.
- Repository tests cover the query filters, not-found behavior, selected public columns, and explicit read errors.
- No migration, publishing UI, route configuration, deployment workflow, or hosting-provider setting was changed.

This preparation is not a request-time route and does not enable publishing. Admin job saves remain drafts, and the database publication guard remains authoritative.

## Hosting partner handoff

Before completing Phase 31, the hosting partner must confirm and integrate a server-capable Next.js 16 deployment target for both apps. The existing GitHub Pages export workflow is not suitable for the required request-time job detail route. Do not remove `output: "export"` or alter deployment configuration until the hosting change is coordinated and validated.

After integration, implement the public detail route using the installed Next.js 16 dynamic-route and request-time rendering guidance, retain the public Supabase key/RLS boundary, and test direct navigation, refresh, unknown slugs, and published-only visibility on staging. Only after those checks pass should a new additive migration replace the Phase 29 publication blocker with validated publishing and audit-preserving rules.

## Not validated here

No Supabase integration database or server-capable staging deployment was available. This phase therefore does not claim that database jobs can be published or that dynamic detail URLs work at runtime.
