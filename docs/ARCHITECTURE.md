# Human Origins — Architecture & Rules

Reference for how the system is built and the rules it enforces. The work plan is [`HUMAN-ORIGINS-FIX-PLAN.md`](./HUMAN-ORIGINS-FIX-PLAN.md). Setup is in the [`README`](../README.md).

## 1. Principles

1. **Canonical data is separate from presentation.** Scientific records never carry screen coordinates; layout lives in `presentation/`.
2. **No source → no factual claim.** Provenance (claim → evidence → source, with roles) is a first-class contract, verified both by declared ids and by graph traversal.
3. **Uncertainty is qualitative, never a score.** The UI names the source role, scope and dating method; it never ranks evidence with a number.
4. **Everything that can be audited is audited.** Releases are gated by `npm run qa:release`; the CMS publishes through the *same* audit.
5. **Append-only identity.** Stable ids are never silently changed; scientific-meaning changes need a migration note and produce a new catalog fingerprint.

## 2. Layers and enforced boundaries

| Directory | Responsibility | Rule (enforced by) |
|---|---|---|
| `domain/` | Types/contracts, branded ids, time engine, labels, research graph + traversal, indexes, immutability | Pure; no React/Next, no infrastructure (`audit:architecture`) |
| `content/` | Canonical data authored in TypeScript, assembled in `catalog.ts` into one frozen `ContentCatalog` | Only source of truth; no legacy data layer (`audit:architecture`) |
| `infrastructure/` | `repository.ts`, validation (`audit.ts`, fingerprint), `cms/` (SQLite store, auth, image pipeline) | Server-only (`import 'server-only'`) |
| `features/explorer/` | `bootstrap.ts` (server) builds a frozen, serializable read model; `selectors.ts`, `state.ts`, `useExplorerController.ts` (client-safe) | Only `bootstrap.ts` may touch content/infrastructure (`audit:boundaries`) |
| `presentation/` | Tree layout, palette, labels, media-delivery resolution | Display-only |
| `components/`, `app/` | React UI; admin under `app/admin`, API under `app/api/admin` | `'use client'` files may not import infrastructure or `bootstrap` except types (`audit:runtime-boundaries`) |
| `migrations/` | V21 → V23 append-only migration manifest | Never delete legacy content without a disposition record |

Data flow: `content/` → `buildResearchIndexes` / `buildResearchGraph` → `buildExplorerBootstrap(catalog, copy)` (server) → deep-frozen core props for the first paint. Phase 7.3 keeps `publications`, `sources`, `specimens`, `occurrences`, `materialEntities`, `sites` and `siteContexts` out of the home-page client bootstrap. `features/explorer/research-data.ts` projects those records by taxon, atlas or relationship scope; `GET /api/explorer/research` serves public projections with `no-store`, and `useResearchData.ts` deduplicates and caches them in memory by scope/taxon. The profile requests taxon data only when its Evidence tab is opened; the dedicated Evidence view requests the selected taxon as soon as that view is entered. Migration requests the atlas projection, while the tree requests the relationship sources used in its captions. The bootstrap keeps only `taxaWithMappedSites`, a compact ID summary for the Map range action. The species route builds and passes only that species' full projection during SSR. Core graph records and indexes remain in the bootstrap. The query panel calls `GET /api/search`, which searches the full catalogue server-side and returns grouped display fields and destinations, including deferred sites/specimens/sources/publications. The public page calls `getLiveContent()`, which merges **published** CMS media/copy over the built-in catalog.

## 3. Data model

**Entities** (`domain/contracts.ts`, `domain/research-model.ts`): Taxon, TaxonName, Occurrence, MaterialEntity, Specimen, Site, SiteContext, Evidence, Claim, Source, Publication, Institution, Collection, Relationship, MediaAsset, InterpretationSet/Position, RelationshipHypothesisSet/Position.

* **Ids** are branded strings (`TaxonId`, `ClaimId`, …) validated at runtime (`^[a-z0-9:-]+$`, bounded length).
* **Immutability**: the catalog is `deepFreeze`d at construction; the explorer snapshot is frozen again after hydration.
* **Fingerprint**: a deterministic hash of the whole catalog (`createCatalogFingerprint`), recorded in `public/assets/catalog-runtime-manifest.json` and checked by `audit:reproducibility`.
* **Physical material, specimen identity and occurrence are never collapsed** into one record.
* **Provenance**: Claim → Evidence → Source with role-aware links (`supports`, `documents`, `dates`, `contextualizes`, `catalogues`, `hosts`, `illustrates`, `interprets`); each claim declares an epistemic basis.
* **Uncertainty**: `ClaimUncertainty` profiles (dimension × state × note) and **interpretation sets** (competing documented positions). Relationships can carry **competing hypothesis sets** (e.g. *H. ergaster*/*erectus*; *H. erectus*/*heidelbergensis*).
* **Time** (`domain/time.ts`): canonical unit is **Ma**; site ages may be ka at the data edge (`kaToMa`/`maToKa`). `TimeInterval{olderMa,youngerMa,uncertaintyMa?,datingClass?}`. `parseAgeLabel` turns labels like `315 ± 34 ka` into intervals and deliberately returns *nothing* for qualitative labels ("Multiple periods", "~100 ka+") rather than inventing precision. Every resolved interval must declare a dating method (`MISSING_SITE_CONTEXT_DATING_CLASS`). The slider's non-linear scale is presentation-only. **Temporal overlap never implies ancestry** (`rangesOverlap`, `intervalsOverlap`, `taxaAtAge` only say who coexisted).
* **Graph** (`domain/research-graph.ts`, `graph-traversal.ts`): a deterministic projection (nodes + directional predicates such as `supported-by`, `documented-by`, `dated-by`; claims point *to* evidence). `traverse`, `findPath`, `provenanceChainForClaim` are cycle-safe; the bootstrap precomputes a serializable `provenanceChains` map for the UI. Presentation-only projections (site views, coordinates) are excluded.

**Standards (conceptual alignment, not imported ontologies):** Darwin Core (Taxon, Occurrence, MaterialEntity; measurements deferred), CIDOC CRM (explicit Institution/Collection/MaterialEntity/event boundaries), W3C PROV-O (Claim→Evidence→Source), Crossref (DOI + bibliographic metadata, reconciled as a validation step, never blind import).

**Migration rules (non-negotiable):** never fabricate ids, dates or provenance; never reinterpret a layout coordinate as geography; never collapse material/specimen/occurrence; never silently change a stable id; never treat a generated/reconstructed image as a fossil observation; never delete legacy content without a disposition record. Legacy plates are quarantined under `public/assets/legacy/` and must not return to production UI without a new provenance review.

## 4. Media

`MediaAsset` = `{subject, roles[], kind, src, variants[], credit, license?, sourceUrl, alt, note, publicationStatus, rightsStatus, sourceLinks}` plus, for images that fill a named page slot, `{slotId, evidenceClass, specimenRef?, assumptions?, generator?, review?}`.

**Image slots** (`content/media-slots.generated.ts`, generated by `npm run images:build` from `tools/images`; helpers and rules in `domain/media-slots.ts`): one slot per row of the image catalog (`afarensis.S02`, `afarensis.L1`, `compare.C03`). A slot fixes role, ratio, size and **evidence class** (A data-derived · B diagram from a licensed scan · C photograph of a real specimen/site/artefact · D reconstruction). `validateSlotMedia` is the single rule set, used by the release audit and by the CMS publish gate: the slot must be open (applicable, not on hold), belong to the image's taxon, and the image must carry the slot's role, class and a compatible kind; class C needs specimen reference, licence, credit and clear rights; class B needs the licence of its input; class D needs an assumptions sheet, generator (or artist) and a reviewer decision `approve`. At most one image per slot is live: publishing a replacement returns the previous one to draft. The class label (“Reconstruction”, “Specimen photograph”, …) is shown next to the image on species pages.

`features/explorer/slots.ts` decides what each slot shows (live image, neutral frame, locked, hidden): the portrait and hero slots always render a frame, other empty slots are hidden from visitors and shown as dashed frames with an Upload link to a logged-in admin. In the CMS, `/admin/media/slots` lists the slots of a species with their status; an upload to a slot is centre-cropped server-side to the slot's ratio, and the slot's role, kind and evidence class are applied by the server, not taken from the client.

* **Roles**: `tree-thumbnail`, `profile-portrait`, `dossier-hero`, `anatomy-plate`, `comparative-morphology`, `specimen-reference`, `habitat`, `behavior`, `scale-reference`, `gallery`, `context`. *Today the UI uses only `tree-thumbnail` and `profile-portrait`; the other roles are reserved for the image briefs in `tools/images/`.*
* **Publication status** (`approved`, `review-required`, `schematic`; `legacy`/`retired` are audit errors for live media) is separate from **rights status** (`clear`, `review-required`, `institutional-terms`, `unknown`).
* **Audit rules**: alt text required; a scientific note recommended; `approved` needs a license or source URL; `review-required` needs a source URL; a `reconstruction` must say it is a reconstruction/illustration; media is self-hosted: local paths must be `/assets/` or `/cms-media/`, `next.config.ts` has no `remotePatterns`, and the CSP `img-src` is `self`.
* **Delivery** (`presentation/mediaDelivery.ts`): declared variant closest to the wanted width → `src` → raw `src`.

## 5. Explorer runtime

Server builds a small core bootstrap once per request; the client reads it and requests taxon records only when the Evidence profile tab or Evidence view needs them, and the atlas projection only in Migration. Relationship-source labels are loaded for the active tree surface. Site IDs remain in the frozen index so deep links can be validated before site records load; `taxaWithMappedSites` retains only the minimal species IDs needed for the Map range affordance. URL state (`species`, `mode`, `time`, `site`, `q`, `journey`) is decoded once after mount (SSR-safe) and written back throttled. Explorer views (one tab bar, also shown above Compare): Tree, Timeline, Migration, Compare. Journey and Evidence are header destinations that keep the selected species. Profile tabs: Overview, Evidence (evidence graph, competing relationship hypotheses, claim ledger with provenance trail), Lifestyle.

**Migration atlas** (`components/MigrationGlobe.tsx` + `components/migration/` + `presentation/globe/`). Map-first stage; the page hero, species rail, global timebar and milestones are not rendered in this mode.
* **Layers**: the base map (ocean, graticule, coastline) is drawn on a 2D canvas by the pure `drawBase`; markers and corridors are an SVG overlay that uses the *same* `makeProjection`, so both always align. Present-day Natural Earth land (public domain) is served from `public/geo` (`land-110m` at once, `land-50m` when idle and the connection is not data-saver or 2G; the detailed one is used only when zoomed in and the camera has settled).
* **Continental shelf**: the sea is drawn in two tones. Natural Earth `ne_10m_bathymetry_K_200` (ocean deeper than 200 m today) is simplified by `tools/geo/build-shelf.mjs` into `public/geo/shelf-edge-110m|50m.json` and painted over a lighter sea tone, so the shelf (Sunda, Sahul, Bering, the North Sea) shows. It is **today's seabed, not a past shoreline**; the About panel and the scene card say so. The build measures ring area on exact coordinates before quantising, and refuses to write a file where a polygon covers a hemisphere: a degenerate ring is read by d3-geo as the whole sphere (this broke an earlier build, and Greenland's ring before it). Fetched only while the layer is on (about 54 KB / 200 KB gzipped).
* **Camera** (`useCamera`): one camera for globe and flat map; drag, two-finger pinch, Ctrl/⌘+wheel (plain scrolling stays with the page), keyboard, scripted fly-to. A touch that starts on a marker is promoted to a pinch when a second finger lands on the map.
* **Time**: Migration has its own story timeline (`presentation/migrationTimeline.ts`). Each scene has an equal share of the track and a dwell time (7 s); the deep-time scene keeps the global non-linear axis inside its share. The shared URL `time` stays the single source of truth (written throttled; two decimals in this mode because 0.1 slider units is about 1.5 ka near the present). The prop echoed back after an emit is ignored once; any other change (Back/Forward, typed URL) moves the story.
* **Rules kept**: corridors are drawn only when *H. sapiens* is the selected taxon (BUG-74); they are generalized bands whose drawn length is chapter progress, never a dated position; coastlines are present-day and the About panel says so; markers carry the evidence kind by shape *and* colour; every site is also listed in the Sites panel.
* **Guards**: `tests/migration-scene-geometry.test.ts` (ring winding, palette contrast), `globe-*.test.ts`, `migration-timeline.test.ts`, and the shipped coastline must contain every registered site and the test islands.

## 5b. Species pages (`/species`, `/species/[id]`)

Server-rendered per request from `getLiveContent()`. `features/explorer/dossier.ts` is the pure read model: lineage and gene flow from registered relationships only, coexistence by time overlap (never ancestry), taxon-scoped sites/specimens/sources from the research projection, previous/next, a **computed** completeness tier and schema.org `Taxon` JSON-LD. Unknown ids → `notFound()`. Canonical URLs, OG, `sitemap.xml` and `robots.txt` use `SITE_URL` (`infrastructure/site/url.ts`).

## 6. CMS (`/admin`)

Self-hosted admin for species images and site copy. Requires **Node ≥ 22.5** (`node:sqlite`).

Environment variables (`CMS_ADMIN_PASSWORD`, `SITE_URL`, `TRUST_PROXY`, `CMS_DB_PATH`, `CMS_MEDIA_DIR`) are listed once, with defaults, in the [`README`](../README.md#quick-start).

* **Upload pipeline** (`infrastructure/cms/assets.ts`, sharp): real-image validation, ≤ 20 MB, ≤ 6000 px, EXIF stripped, WebP `thumbnail`/`card`/`detail` (never upscaled; only variants that exist are declared) → saved as **draft**.
* **Publish gate**: publishing — or editing anything already live — dry-runs `validateCatalog` on the catalog *as it would become*. Failure → HTTP 422 with the audit codes; nothing is written.
* **Privacy & serving**: files are served by `app/cms-media/[id]/[file]` (strict allow-listed names; path traversal tested), **not** from `public/` (Next.js indexes `public/` at startup, so runtime uploads there would 404 until a restart). Drafts are visible only to a signed-in admin; published files are public and `immutable`-cached.
* **Copy**: slots are registered in `content/copy-registry.ts` (the single source of fallback wording); unpublishing restores built-in text. Add a slot = one registry entry + `getCopy(copy,'slot.id')`.
* **Safety nets**: `getLiveContent()` serves the built-in catalog if the CMS store cannot open or the merged catalog fails the audit. History records every upload/edit/publish/delete.
* **Auth**: one shared password, timing-safe compare, random expiring sessions (HttpOnly, SameSite=Lax). In production the dev fallback password is never accepted (login answers 503 until `CMS_ADMIN_PASSWORD` is set). Failed logins are throttled per client (5 per 15 min) only when `TRUST_PROXY=1`, because client identity is untrustworthy otherwise; independently of that, a process-wide tarpit slows every login after 10 recent failures (250 ms doubling to 5 s, at most 8 delayed attempts in flight, never a lock-out) (`infrastructure/cms/rateLimit.ts`). `proxy.ts` (Next 16's replacement for `middleware.ts`) rejects state-changing `/api/admin` calls whose Origin/Referer host differs from the serving host and redirects cookie-less `/admin` requests. It only checks cookie presence (it cannot load `node:sqlite`); the real check is in the dashboard layout and every API route. Do not add a root `app/loading.tsx`: it streams a 200 before `notFound()`/`redirect()` can set the status (guarded by `tests/route-hardening.test.ts`).
* **Limits**: single shared admin; no roles or rate limiting (put `/admin` behind host access control); taxon-level images only; needs a persistent writable disk (on read-only/serverless hosts the public site falls back to built-in content, but uploads need an external DB + object store — `store.ts`/`assets.ts` are the seam). Back up `.cms-data/` as one volume.

## 7. Sources & editorial policy

* **Source roles**: institutional record, institutional synthesis, peer-reviewed paper, museum 3D record. Evidence is `documented` (a specific observation/specimen/result) or `interpreted` (a synthesis).
* The Smithsonian Human Origins Program records (species/specimen pages and 3D Digitization objects) are the primary institutional sources; the UI links out instead of mirroring third-party meshes. URLs live in `content/sources.ts`.
* **Publication metadata verified against publisher/PubMed records (V20):** Hublin et al. 2017 *Nature* 546:289 (10.1038/nature22336); Richter et al. 2017 *Nature* 546:293 (10.1038/nature22335); Hublin et al. 2018 correction *Nature* 558:E6 (10.1038/s41586-018-0166-3); Meyer et al. 2014 *Nature* 505:403 (10.1038/nature12788); Green et al. 2010 *Science* 328:710 (10.1126/science.1188021); Garcia et al. 2010 *Quaternary Geochronology* 5:443 (10.1016/j.quageo.2009.09.012). DOIs must be unique (`DUPLICATE_PUBLICATION_DOI`).
* Site dating-method classifications: Jebel Irhoud (thermoluminescence, 315 ± 34 ka), White Sands (`multiple`), Sterkfontein (`multiple`, genuinely conflicting estimates) and Drimolen (`multiple`) were verified against published sources; the remaining sites use established textbook classifications and still need a source-level review.

## 8. Quality gates

`npm run qa:release` = `qa:phase3` (= `qa:phase2` + `audit:graph-traversal`) → `check` → `test` → `build`.

| Gate | Guards |
|---|---|
| `validate:syntax` | TS/TSX transpiles in all source roots |
| `audit:architecture` | No `any`/`@ts-ignore`, no legacy imports, canonical roots only |
| `audit:boundaries`, `audit:runtime-boundaries` | Server/client separation (see §2) |
| `audit:version` | `package.json` ↔ catalog ↔ manifests ↔ README release agree |
| `audit:ui` | Every button has a type and a handler (a `type="submit"` is accepted only if the file wires `onSubmit`); no dead `#` links; interactive SVG titled |
| `audit:media`, `validate:assets`, `validate:data` | Media quality, asset manifest, full referential/semantic validation of the catalog |
| `audit:research-model`, `-indexes`, `semantic`, `provenance`, `uncertainty`, `graph`, `migration`, `graph-traversal` | Model invariants, indexes, provenance, uncertainty, graph safety, migration manifest, traversal (every claim reaches a source) |
| `audit:species-pages` | Every authored species page against `validateSpeciesPage` (taxon id, publication references, content rules) |
| `audit:reproducibility` | Live fingerprint equals the manifest |
| `check` | syntax + lint + data + assets + `tsc --noEmit` |
| `test` | Vitest (all unit tests; `npm test` prints the count) |
| `build` | `next build` |

Also available: `npm run test:e2e` (Playwright: smoke, species, responsive, visual), `qa:installed`, `backup:cms`, `restore:cms`.
Accessibility is checked with axe-core (WCAG 2.x A/AA, serious and critical findings) by `npm run test:a11y` on home, about, compare, evidence, migration and three species pages, on every viewport (desktop, phone, iPhone SE and tablet). The lineage and evidence graph containers are excluded by decision. `qa:release` does not start a server, so this check runs in the e2e stage, against a running server.

## 9. Checklists

**Version bump** (`npm run bump -- X.Y.Z` automates this). It changes release/schema in: `content/catalog.ts` (`schemaVersion`, `modelVersion`, `release`); `package.json` (`version`, then `npm install --package-lock-only`); `infrastructure/validation/audit.ts` and `scripts/audit-research-model-entry.ts` (pinned schema/model); `tests/bootstrap-contract.test.ts` and `tests/foundation-integrity.test.ts`; `public/assets/asset-manifest.json` (`version` = release without the leading `0.`); `public/assets/catalog-runtime-manifest.json` (release, schema, **fingerprint** — print it with `catalogRuntimeMetadata`); `README.md` (`**release**` marker). Bump the schema only when the *canonical* model changes.

**Add a taxon** (typically): `content/taxa.ts`, `taxon-names.ts`, `media.ts` (+ default media id), `relationships.ts`, lineage labels/palette (tree layout is automatic: `presentation/graphLayout.ts`; the home graph shows only `featured.mainPathTaxonIds`); then sources, specimens, evidence, claims, sites as available. Run `npm run validate:data`.

**Add a media role / copy slot / field**: update the contract, `labels.ts`, audits and tests; scientific-meaning changes need a migration note and a new fingerprint.

## 10. Known technical debt

Tracked in [`HUMAN-ORIGINS-FIX-PLAN.md`](./HUMAN-ORIGINS-FIX-PLAN.md) where it is covered: e2e coverage (phase 0) · bootstrap payload (phases 0 and 7) · URL state (phase 1) · CSS tokens and hard-coded colours (phase 7). Not yet in the fix plan: login rate limit is per process (in-memory) · thin CMS e2e (no upload→publish scenario, no axe gate) · dev-only `npm audit` findings in the `eslint-config-next` chain (no patched `braces` release exists; production dependencies report 0).


## 11. Species images: import, placement and review

* **Hand-off import** (`tools/images/import-handoff.ts`, pure helpers in `tools/images/handoff.ts`). Reads a hand-off package (HANDOFF.md, REFERENCE.md, the image files) and creates **drafts** in the CMS through the same code the admin upload uses. It never approves a review and never publishes. Status words in the hand-off are honoured: a suspended, forbidden, missing or alternate image is never imported as a slot. It needs an explicit `--generator-name` and `--generator-date`: the hand-off does not record which tool made the images, and the importer does not guess. Every SHA-256 is checked against the hand-off table before anything is written.
* **Licensed artefact import** (`tools/images/licensed-assets.json`, `tools/images/import-licensed-assets.ts`). The separate importer accepts only registered class-C L2 artefact photographs, validates source page, allowed licence pair, creator/credit, object context, dimensions and non-destructive aspect ratio, then downloads into the CMS as a draft. It records the downloaded SHA-256, never publishes, and refuses to overwrite an occupied slot. Run `npm run images:import-licensed -- --dry-run` to validate remote sources, or pass `--db` and `--media` to create drafts.
* **Provenance.** The audit requires a `sourceUrl` on any row that still needs review (`REVIEW_MEDIA_WITHOUT_SOURCE`). The importer takes that URL from the taxon's own catalogued source (`content/sources`), never from a string in the script; `tests/import-linkage.test.ts` checks every taxon has one.
* **Review gate.** A class-D reconstruction goes live only after a named reviewer records an approval (`SLOT_D_UNREVIEWED`). Class-C artefact photographs remain CMS drafts until an administrator checks object identity, caption and licence before publishing. Until then the public site shows nothing for that slot. A sandbox test that used a stand-in reviewer was discarded; it must never be the basis for publishing.
* **Placement.** Scene images (habitat S10, behaviour S11, specimen X1) sit beside the section they illustrate (`features/explorer/slotPlacement.ts`, sections chosen by a fixed preference order, falling back to the next section a page has). The wide scene image S03 becomes the header banner when it is live (`dossier-hero.has-banner`), with its class, credit and assumptions in a caption. The species portrait is the CMS default picture (normally S02). `mediaByRole` (features/explorer/dossier.ts) prefers that designated id; a specimen reconstruction (series X, one named fossil) never stands in for the whole species, even as the only candidate.
* **Editor preview and visitors.** A signed-in editor sees an empty frame in every open slot, with its code and an Upload link. A visitor sees at most one neutral frame: the header image slot ("Image in preparation: Header image"), and only on a species that has that slot and no approved picture yet. Scene and gallery slots stay hidden from visitors until approved, and on-hold slots are hidden from everyone (their hold reason is internal).
* **Portrait frame.** A species portrait keeps its 4:5 face frame at every width (phone and tablet included); a 3:2 or 16:9 frame cut the face off. `tests/portrait-frame.test.ts` guards it.
* **Visitor wording.** Labels a visitor reads are plain language: the header slot is "Header image", the completeness checklist says "Its own picture in the tree view", and the record and sources headings never use data-model terms. `tests/visitor-copy.test.ts` and `tests/public-wording.test.ts` guard it.

## Search, crawlers and structured data

Canonical rules: `/?species=X` without a mode canonicalises to `/species/X`; any mode canonicalises to `/`; the comparison view (`cmp`) is `noindex`. Species titles keep the date when they fit in 60 characters. Meta descriptions are taken from text the page already shows, between 120 and 160 characters, and never add a claim.

Crawler policy (`app/robots.ts`): training crawlers are blocked (GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, CCBot). Search and retrieval crawlers are allowed (OAI-SearchBot, Claude-SearchBot, PerplexityBot, Googlebot, Bingbot, Applebot). The user-triggered fetchers (ChatGPT-User, Claude-User, Perplexity-User) are allowed too; their operators state that robots.txt may not apply to them, so the file is a request, not enforcement. Each token was checked against the operator documentation.

Structured data: each species page emits one `@graph` with a Taxon (scientific name, rank, description, citations) and a breadcrumb. No parent taxon is written, so ancestry is never asserted. The About page emits an AboutPage and a breadcrumb; the home page emits a WebSite. No Organization node is written, because no verified organisation identity exists. `/admin` and `/api` responses carry `X-Robots-Tag: noindex, nofollow`.

The sitemap lists only canonical pages (21 at the time of writing), and sets `lastmod` from the reviewer date on species pages that have one. `/llms.txt` is a short index of the key pages built from the catalog; it follows a proposed convention and does not promise any effect on search or answer engines.

## Decisions on caching and Content Security Policy

Public HTML is still rendered per request with `no-store`. Pages depend on the URL and on live CMS content, and a cache that is not revalidated by tag would show published changes late. Caching waits for a decision on the hosting and CDN setup, and for a tag-based revalidation design.

The planned Content Security Policy shape is a per-request nonce. Pages are rendered dynamically, and the framework scripts that carry the page data change with each request, so a hash cannot cover them. The `unsafe-inline` and `unsafe-eval` entries stay until the nonce is in place and the end-to-end suite passes without them.
