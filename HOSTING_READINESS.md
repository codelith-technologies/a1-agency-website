# Hosting Readiness

## Current state

Both `apps/web` and `apps/admin` are configured for Next.js static export. `npm run build:pages` assembles the static outputs for the existing GitHub Pages workflow. The local web, admin, and pages builds pass.

Static hosting does not provide request-time Next.js rendering or server-side handlers. It therefore cannot meet runtime-dependent requirements such as resolving arbitrary database-created job slugs at request time or securely processing real public application, CV, contact, or employer submissions. Phase 31 and Phase 32 documentation already identify server-capable hosting as a prerequisite for those workflows.

## Required before customer delivery

- The hosting partner must confirm the target architecture and integrate any required server-capable Next.js runtime. No hosting or deployment configuration was changed in this audit.
- Confirm production environment configuration through the authorized deployment owner. Browser bundles must contain only public client configuration; service-role credentials must remain server-side.
- Have the authorized Supabase owner verify the linked project and remote migration status before applying migrations. This audit did not query or modify remote Supabase.
- After hosting integration, test direct job-detail navigation and refresh, published-only public reads, staff authorization, real submission persistence, private document handling, and responsive layouts on the deployed target.
- Confirm deployment rollback and operational ownership with the hosting partner.

## Audit limitation

The local linked project reference matched the configured Supabase endpoint references, but remote migration status remains unverified. The local Supabase CLI shim and project configuration file were unavailable, so no remote inspection or mutation was attempted.

