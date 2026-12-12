# Human Origins

An interactive, research-oriented atlas of human evolution: an evolutionary tree, timeline, migration globe and evidence explorer built on an auditable data model (claim → evidence → source, qualitative uncertainty, competing hypotheses).

## Current release

**0.33.0** — catalog schema `4.2.0`

Status in one line: strong, tested foundation (data model, provenance, uncertainty, graph, CMS) and a green `qa:release`; the home graph shows the **11-taxon main path** by design (the other 7 taxa keep their own species pages). The current work is the explorer fix plan, [`docs/HUMAN-ORIGINS-FIX-PLAN.md`](docs/HUMAN-ORIGINS-FIX-PLAN.md), which is the only plan. The paleo Migration rebuild is not part of this plan.

## Documentation

| File | What it covers |
|---|---|
| [`docs/HUMAN-ORIGINS-FIX-PLAN.md`](docs/HUMAN-ORIGINS-FIX-PLAN.md) | **The only plan (approved basis).** Bug list (BUG-xx) and phased fix plan with acceptance criteria. Read it first. |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Layers and enforced boundaries, data model, media, CMS, editorial rules, quality gates, checklists |
| [`tools/images/`](tools/images/prompts/_global.md) | Image production briefs: 237-row catalog (`catalog.csv`/`.json`) and self-contained prompts for reconstructions (`npm run images:build`) |
| [`tools/images/TREE-SPECIMEN-MEDIA.md`](tools/images/TREE-SPECIMEN-MEDIA.md) | Licensed main-path tree specimen sources and safe CMS draft-import workflow |
| [`AGENTS.md`](AGENTS.md) | Entry point for AI coding agents: how to work through the plan |
| `docs/reference-ui.png`, `docs/mobile-qa/` | Original UI reference and mobile QA screenshots |

## Quick start

Requires **Node ≥ 22.5** (`.nvmrc`; the CMS uses the built-in `node:sqlite`).

```bash
npm install
npm run dev          # http://localhost:3000
npm run qa:release   # full release gate: audits + lint + typecheck + tests + build
```

Admin CMS: <http://localhost:3000/admin> · Species pages: <http://localhost:3000/species>

| Env var | Default | Purpose |
|---|---|---|
| `CMS_ADMIN_PASSWORD` | `change-me-now` (dev only) | Admin password: **required in production** (login is disabled without it) |
| `SITE_URL` | `http://localhost:3000` in development; required HTTPS URL in production | Public origin for canonical links, sitemap, OG and JSON-LD |
| `TRUST_PROXY` | `0` | Set to `1` only behind a trusted reverse proxy that overwrites forwarding headers; enables per-client login throttling |
| `CMS_DB_PATH` | `.cms-data/cms.sqlite` | CMS database |
| `CMS_MEDIA_DIR` | `.cms-data/media` | Uploaded images |

For production, set `SITE_URL=https://your-domain` during the build as well as runtime; production builds fail without it. Back up the CMS with `npm run backup:cms -- /backups/unique-name`, and restore safely into a new directory with `npm run restore:cms -- /backups/unique-name /data/cms-restored`.

## Run and test: owner checklist

Run these in order. Each step says what success looks like.

1. **Install and gate.** `npm install` then `SITE_URL=https://example.com npm run qa:release`. Success: the command exits 0 and ends with the build. The gate runs the audits, lint, typecheck, the unit tests and the production build.
2. **Run the site.** `CMS_ADMIN_PASSWORD=choose-a-password npm run dev` and open <http://localhost:3000/species/afarensis>. Success: the page shows the heading, *At a glance*, *What is debated* and a *Sources* list at the end; the phone-width layout collapses the sections.
3. **Admin slots.** Open <http://localhost:3000/admin/login>, sign in, then go to *Image slots*. Choose a species, use *Upload* on an empty card, pick a photograph, fill *Alt text* and *Note*, and upload. Publish a reconstruction (class D) only after you add the assumptions sheet, the generator and a reviewer decision of *Approve*. Success: the image appears on the species page with its class caption.
4. **Browser tests (not run in the build sandbox).** `npx playwright install chromium`, then `CMS_ADMIN_PASSWORD=choose-a-password npm run test:e2e`. Success: all specs pass. The first run may need `npm run test:visual:update` to create the visual baselines, which you then review and commit.
5. **Reference check (needs internet).** `npm run check:references` compares every publication DOI with Crossref. Fix any mismatch in `content/publications.ts` before a page cites that reference.

If a step fails, send the exact command and the first error lines; the status of each bug and phase is in `docs/HUMAN-ORIGINS-FIX-PLAN.md`.

## Useful commands

| Command | Purpose |
|---|---|
| `npm run qa:release` | Everything that must pass before a release |
| `npm run validate:data` | Validate the whole catalog |
| `npm run test` | Unit tests (Vitest) |
| `npm run test:e2e` | Playwright smoke + species-page tests |
| `npm run test:a11y` | axe check outside the graph (WCAG 2.x A/AA, serious and critical) on every viewport; needs a running server |
| `npm run perf:baseline` | Lab measurements: mobile CPU x4 and Fast 4G, desktop unthrottled, medians of five runs; needs a running server |
| `npm run build:standalone` | Self-contained server build for VPS / container hosts |
| `npm run backup:cms` | Consistent snapshot of `.cms-data/` (SQLite + media) |
| `npm run typecheck` · `npm run lint` | Types / architecture + UI audits + ESLint |

## Developing from another device

`npm run dev` accepts requests only from `localhost` and `127.0.0.1`. To open the dev server from a phone or another computer, list its hostname or IP in `ALLOWED_DEV_ORIGINS` (comma-separated, no port), for example `ALLOWED_DEV_ORIGINS=192.168.1.20 npm run dev`. Production is not affected.

## Architecture

Layers, enforced boundaries and the rules that never change (no source → no factual claim; uncertainty is qualitative; reconstructions are never presented as fossil photographs; nothing is published without passing the audit) are in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), sections 1 and 2.
