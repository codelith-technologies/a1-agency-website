# A-One Foreign Employment Agency — Monorepo

Enterprise-grade monorepo for A-One Agency, separating the public recruitment portal from the internal administration dashboard while sharing canonical data models, UI design tokens, validation schemas, and database clients.

---

## 🌐 Live GitHub Pages Links

* 🌍 **Public Website:** [https://codelith-technologies.github.io/a1-agency-website/](https://codelith-technologies.github.io/a1-agency-website/)
* 🛡️ **Admin Portal / Login:** [https://codelith-technologies.github.io/a1-agency-website/admin/](https://codelith-technologies.github.io/a1-agency-website/admin/)
* 📊 **Admin Dashboard:** [https://codelith-technologies.github.io/a1-agency-website/admin/dashboard](https://codelith-technologies.github.io/a1-agency-website/admin/dashboard)

### 🔐 Staff Authentication
The demo credential screen and hard-coded password login have been removed.
Create a real staff account in Supabase Auth, then add the matching trusted role
to `public.staff_profiles`. Never commit staff passwords or auth tokens.

---

## 🏗️ Architecture Overview

Managed via **NPM Workspaces** and orchestrated with **Turborepo**:

```
a1-agency-monorepo/
├── apps/
│   ├── web/                    # Public Portal (Next.js 16)
│   │   └── src/app/            # /, /about, /jobs, /countries, /employers, etc.
│   │
│   └── admin/                  # Agency Management Dashboard (Next.js 16)
│       └── src/app/            # /dashboard, /jobs, /applicants, /reviews, etc.
│
├── packages/
│   ├── types/                  # @a1/types — Canonical TypeScript data models & DTOs
│   ├── ui/                     # @a1/ui — Shared UI primitives, breadcrumbs, cn()
│   ├── config/                 # @a1/config — Tailwind CSS v4 design tokens & theme
│   └── database/               # @a1/database — Supabase clients & Zod validation schemas
│
├── .github/workflows/          # GitHub Pages CI/CD automated deployment workflow
├── scripts/build-gh-pages.mjs  # Unified builder for GitHub Pages
├── turbo.json                  # Turborepo task pipeline
└── package.json                # Root workspaces definition
```

---

## 🚀 Quick Start (Local Development)

### 1. Install Workspace Dependencies
From the repository root:
```bash
npm install
```

### 2. Run Both Applications Concurrently
```bash
npm run dev
```
Turborepo will concurrently launch:
* 🌐 **Public Website:** [http://localhost:3000](http://localhost:3000)
* 🛡️ **Admin Dashboard:** [http://localhost:3001](http://localhost:3001) (redirects to `/dashboard`)
* 🔐 **Admin Login:** [http://localhost:3001/login](http://localhost:3001/login)

### 3. Build for GitHub Pages
```bash
npm run build:pages
```
Outputs the complete unified static build for both website and dashboard into `dist/`.

## Employer requests and contact messages

The admin portal manages `employer_requests` and `contact_messages` for active owners,
administrators, and recruiters. Apply the Phase 33 migration before using these
modules; row-level security and column grants remain the authority for access.

The public employer and contact forms are still local-only demonstrations. They
validate entries in the browser but do not transmit or persist them. The employer
consent choice is therefore not recorded; it is only checked locally in the preview.
