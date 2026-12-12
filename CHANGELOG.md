# Changelog

## Unreleased

### One header, one disclosure id (fixes CI run #71's four E2E failures)
- The streamed Suspense fallback header is gone. `<SiteHeader>` rendered `<Suspense fallback={<SiteHeaderFallback/>}>` around the resolved header, so on the force-dynamic routes every page here uses, Next streamed a full fallback header (`.brand`, `summary.mobile-menu-toggle`, `#mobile-navigation`) and then the resolved header into the same document; the React streamed-boundary wrapper (`div#S:0[hidden]`) kept holding the fallback copy in the live DOM after hydration (CI traces show both copies at failure time). That made `.brand` and `#mobile-navigation` resolve twice (failures A and D) and gave a no-JS reader two header copies. Every page that shows the header is `dynamic='force-dynamic'`, so `useSearchParams()` needs no boundary and the header is now a single server-rendered element: served and hydrated markup are the same component (`SiteHeaderMarkup`), the served links carry the resolved destinations, and the pre-hydration contract is unchanged (native `<details>` disclosure, real hrefs, no inert control). `tests/e2e/mobile-nav-fallback.spec.ts` now targets the plain `.topbar` locator — strict mode fails if a second header ever appears again — and the unit test moved to `tests/site-header-served.test.tsx`, asserting the same disclosure contract plus exactly one header and one `#mobile-navigation` id.
- The mobile menu state can no longer be lost at hydration or fall out of sync (failures B and C). Before, the menu could be opened before the framework chunks executed; the `toggle` event fired before React could listen, so React kept `open=false`, the menu was left with a stale `aria-expanded`/icon and — because the Escape/outside-tap listeners were attached in an effect keyed on `open` — no way to close it; on CI the boundary activation also replaced the header subtree, which closed a menu the reader had just opened. Now the native `[open]` attribute is the source of truth: React reads it on mount and mirrors it through a `toggle` listener on the `<details>` element, and the key (Escape, Tab trap), pointer (outside tap) and desktop-width listeners are attached once for the lifetime of the header instead of per open, so there is no attach window after reopening. Focus moves into the menu on open and returns to the toggle on Escape, as before. Verified against the production build with a chunk-delay probe (toggle clicked pre-hydration: the menu survives hydration with `aria-expanded` synced, Escape/outside tap close it, single header throughout; five runs, plus unthrottled runs).

### Mobile navigation before hydration (second pass)
- The mobile menu is a native `<details>` disclosure now, in the served header and in the Suspense fallback: it opens with Enter from the keyboard and its links navigate before React attaches (and with scripts blocked), so no served variant of the header carries a control that does nothing until hydration. The hydrated header adds the focus trap, Escape/outside-tap closing, the `aria-expanded` mirror and the Space key on top of the native state; the summary carries `role="button"` because Chromium does not expose the button role for a summary inside a `display: contents` parent. Regression tests: `tests/e2e/mobile-nav-fallback.spec.ts` (framework chunks blocked, so the page never hydrates; 320/360/390/768 px) and `tests/site-header-fallback.test.tsx` (served markup has no click-controlled toggle). Finding reported, not changed: on force-dynamic routes Next streams the fallback header and the resolved header into the same HTML, so a no-JS reader receives two header copies (the second is the one shown and interactive; pre-existing behaviour, owner decision needed if it should be deduplicated server-side).

### Search metadata coverage (phase 9 follow-up)
- `seoDescription` now cuts an over-long catalog fallback with the same sentence/word rule as page text (before, a species without an authored page got its full catalog description, over 160 characters). Nothing is invented; a source text shorter than 120 characters stays short.
- Production metadata coverage for all 18 species: `tests/species-metadata.test.tsx` runs the real `generateMetadata` per species (unique titles ≤ 60, absolute canonicals, indexable, descriptions from page text) plus the sitemap (18 species + 3 canonical static pages, `lastmod` only where a reviewer date exists) and the explorer canonical/noindex rules. Reported limitation: the descriptions of `boisei`, `ergaster` and `robustus` are 76–106 characters because their catalog records are that short — these are outside-graph taxa whose content is parked; filling them is a content decision, not a padding task.

### Release gate portability
- The data audits (`validate:data`, `audit:media`, `audit:research-model`, `audit:*`, `images:build`, `check:references`) invoked `tsc` through a bare `execFileSync`, which cannot exec the `.cmd` shim on Windows (`spawnSync tsc ENOENT`). They now resolve TypeScript's own `bin/tsc` and run it with the current Node binary (`scripts/lib/tsc-bin.mjs`), identical behaviour on Linux/macOS. CI on ubuntu is unaffected.

### CSS audit (phase 7.4 counting tool)
- `npm run audit:css` (read-only): reproducible counts for the plan's CSS debt — lines per stylesheet (globals 5303 + atlas 454 = 5757 against the deferred < 2500 target), 19 `!important`, 49 media queries, 126 selector definitions repeated across rules (top: `.tree-shell` 10×, `.topbar` 9×), and 39 class names no source or test file references (deletion is an owner decision; the 2026-10-12 purge protocol — computed-style fingerprint over page×width combinations — must be repeated first). The graph-lineage list is empty: no frozen class is unreferenced. The read-only report now runs inside `qa:release` via `qa:phase3`; this makes the existing measurements visible on each release-gate run without turning the outstanding CSS debt into an unapproved deletion or a new failure threshold.

### Performance and accessibility (phase 7, in progress)
### Performance baseline refresh (phase 7.1–7.2, in progress)
### Initial React Flight measurement (phase 7.1 acceptance, diagnostic)
### Desktop JavaScript attribution (phase 7.1 follow-up)
### Species page Flight payload reduction (phase 7.3 follow-up)
- The first production Flight measurement showed Home at 159,864 bytes (just below its 160 KiB target) and the Neanderthal species page at 257,028 bytes (above its 120 KiB target).
- The species page's interactive EvidenceGraph and SpecimenGallery client boundaries no longer receive the entire ExplorerBootstrap and taxon research projection. They now receive only their rendered evidence/specimen records plus the source and site-context subsets the evidence view actually reads. The existing Inspector path retains its current selector-backed contract. No records, labels, links, or visible interactions are intentionally removed.
- The production five-run workflow confirmed the compact projection: Neanderthal initial Flight fell from 257,028 to 96,910 bytes (160,118 bytes / 62.3% lower), now 25,970 bytes below the 120 KiB budget. Home measured 159,864 bytes, 3,976 bytes below its 160 KiB budget.
- Added a tracked Flight baseline and a unit contract for both route budgets. The production Performance workflow now runs the same measurement with `--enforce`, so future Home or Species payload growth beyond either budget fails the gate. This gate checks raw UTF-8 initial Flight model bytes, not compressed HTTP transfer or later RSC navigations.
- Added focused unit and browser regression checks for the Neanderthal evidence graph and specimen list so the compact client projections are verified for both data presence and rendered records.

- Clarification: the existing baseline `bytes.script` sums script responses that finish during the 1.5-second post-load observation window. It is not a strict parser-initial JavaScript metric and can include early post-load module requests. Against the tracked reference, that observation window is higher on Home desktop (+20,332 bytes) and Evidence desktop (+11,370 bytes), and lower on Home mobile (-36,351), Compare mobile (-49,660) and Migration mobile (-56,458); Species is effectively flat (+131). These are diagnostic window deltas, not proven initial-JS regressions. A strict initial-JS metric remains open.
- Extended the diagnostic CPU profiler to include unthrottled Home and Evidence desktop scenarios, while keeping the existing three-run mobile profiles at CPU x4/Fast 4G. On desktop, Home's main application-level samples are in `EvolutionGraph.tsx` and `graphLayout.ts` (the graph remains frozen); Evidence is dominated by Turbopack/Next runtime work, with `ExplorerShell.tsx` sampled at about 2 ms. No UI or graph changes were made from this profile alone.

- Added `npm run audit:react-flight` to inspect the actual initial App Router Flight model embedded in the production HTML for Home and the Neanderthal species page. It extracts Next's type-1 `self.__next_f.push` chunks, measures their concatenated UTF-8 payload bytes, and reports HTML and standalone gzip diagnostics separately.
- The performance workflow now captures this report alongside the five-run baseline and CPU profiles. The diagnostic records the 160 KiB Home and 120 KiB species budgets but does not fail the build yet: the first production measurements must be reviewed before turning those targets into a gate.
- Scope is explicit: initial document Flight only; it does not count separately navigated RSC requests, HTML outside the Flight model, client JavaScript, or compressed HTTP transfer. No data flow or rendered UI changes.

- Refreshed the tracked eight-route Chromium baseline from the successful five-run production workflow #81, measured on main commit `5ea45087955c4fec9131a2898251de7736256ae1` (Linux x64, Intel Xeon 6975P-C, Node 22.23.5). The JSON retains all five LCP/TBT samples, per-route script chunk byte totals, and CLS source rectangles.
- Added regression coverage for baseline provenance, route/sample completeness, byte accounting, CLS attribution, HTML under 150 KiB, non-graph mobile TBT under 200 ms (Compare 65 ms, Migration 81 ms, About 60 ms), and font transfer not exceeding the tracked reference. Home and species remain excluded from the TBT gate because their evolutionary graph is frozen.
- The Evidence progressive-disclosure E2E test now checks source and time-landmark disclosure only. Its former 25-control assertion belonged to phase 10, not this functional test; the refreshed baseline records 28 visible desktop controls, and the phase-10 target remains open rather than being hidden or declared met.
- The first post-change E2E run exposed a nested-summary locator ambiguity in the time-landmark test; the click now targets only the disclosure's direct-child summary, preserving the intended behaviour check.
- Not yet accepted: the JSON bootstrap diagnostic is not a React Flight wire measurement; the strict initial-JS no-increase check also remains open (the refreshed run is slightly higher on some routes). No phase-7 acceptance is claimed.

- A read-only `npm run audit:bootstrap-payload` diagnostic compiles and runs the real `buildExplorerBootstrap` projection, then reports raw/gzip bytes per top-level field plus the aggregate. The seven phase 7.3 candidate collections are also serialized together as one JSON object, so their combined gzip size is measured correctly (individual field gzip sizes are explicitly non-additive). The optional `--json <path>` output produces a machine-readable report. The report records the commit and Node runner context and explicitly identifies that it measures the built-in catalog only (published CMS media/copy are excluded). This is a JSON projection measurement, not a claim about the full React Flight wire payload. The diagnostic is included in `qa:release` without changing the data flow or setting an unapproved threshold.
- A dedicated `Performance baseline` GitHub Actions workflow now builds the production site with `SITE_URL=https://example.com`, captures the normalized bootstrap JSON report, runs the existing Playwright protocol across all eight scenarios (five medians each), and uploads both reports as a 30-day artifact. It runs on manual dispatch and on relevant main-branch code changes, including changes to the payload diagnostic; runner-specific measurements remain artifacts rather than being presented as universal performance numbers.
- Measurement protocol: `npm run perf:baseline` (mobile: CPU x4 and a Fast 4G profile; desktop: unthrottled; medians of five runs). Baseline in `tests/perf/baseline.json`; the after-change run in `tests/perf/after-phase7.json`.
- The client bootstrap no longer carries the audit-only publication fields (`note`, `verifiedOn`, `verification`): 5 to 6 KB less HTML on the wire on pages that carry explorer data. Fields the UI reads (including `kind`) are unchanged.
- Time milestones: accessible names contain the visible label (axe `label-content-name-mismatch`, nine nodes on Evidence).
- Compare: the Genetics chip text now meets 4.5:1 (5.8:1 on its background; axe `color-contrast`, two nodes).
- Repeatable axe check outside the graph: `npm run test:a11y` (axe-core 4.14, now a development dependency). The lineage and evidence graph containers are excluded, as frozen by decision; the check covers about, compare, evidence, migration and species, and all five pass.
- Species page: the 3D viewer button had 1.6:1 contrast because the `.dossier a` reset forced the body text colour; it keeps its dark text now (`.dossier .viewer-btn`). The specimen note is lightened to 7.0:1 (was 3.9:1). These are visible colour changes in the specimen archive.
- The stylesheet split was reverted: Turbopack's CSS bundling changed the rule order, and `experimental.cssChunking: 'strict'` is supported only with webpack.
- Explorer bootstrap: the browser no longer receives fields that no component reads (`identifiers` on publications and sources, `contributors` on publications). The narrowed `ClientPublicationRecord` and `ClientSourceRecord` types make a future read fail the type check. Serialised payload: home 357 KB to 309 KB, species 432 KB to 384 KB; rendering unchanged.
- Migration atlas: the live region announces the scene only, not the count of visible sites, so playback does not repeat it (phase 7.5). The count stays visible on screen.
- Header navigation: a link pressed right after a selection keeps the species and the mode. The header now builds the target from the address bar at click time, because `useSearchParams` can lag an explorer URL write (navigation.spec.ts:31 failed about one run in six before this; 32 of 32 pass in the repeat run afterwards).
- Axe gate extended: `tests/e2e/a11y-responsive.spec.ts` runs on every viewport (desktop, phone, iPhone SE, tablet) and on eight routes (home, about, compare, evidence, migration and three species pages). 32 of 32 pass.
- Home page: preload hints for the three hero images, each limited to the viewport that shows it (the hero is a CSS background, which the browser found late). Home mobile LCP median 1960 ms, from 3352 ms at baseline (five runs, Fast 4G and CPU x4; raw result in `tests/perf/after-lcp-hero.json`). Rendering unchanged (max 2/255 noise).
- Search: canonical rules for the explorer (`?species=X` points to `/species/X`, modes point to `/`), `noindex` for the comparison view, titles up to 60 characters, and descriptions of 120 to 160 characters taken from page text.
- Crawler policy in `robots.txt`: training crawlers blocked, search and retrieval crawlers allowed, tokens checked against the operators' documentation. The sitemap lists the 21 canonical pages with `lastmod` where a reviewer date exists. Both files are no longer forced dynamic.
- Structured data: one `@graph` per species (Taxon without any parent taxon, and a breadcrumb), AboutPage on About, WebSite on the home page. `X-Robots-Tag: noindex` on `/admin` and `/api`.
- `/llms.txt`: a short index of the key pages, built from the catalog, with an ETag. It follows a proposed convention and makes no promise about search or answer engines.
- Not yet met: the mobile TBT budget (under 200 ms) and the payload budgets. Measured mobile TBT is between about 0.2 s and 1.5 s, and the run-to-run spread is larger than the changes so far.

### Explorer UX
- Compare shows the same Tree / Timeline / Migration / Compare tab bar as the explorer, so it is no longer a dead end; focus returns to the selected tab after a switch.
- On phones the four view tabs share one row (icon above label) instead of wrapping Compare to a second line.
- Compare portraits: the avatar image is contained in its 68 px circle (`position: relative`); before, it filled the whole header cell, appeared enlarged and blurred, and hid the taxon name.
- Touch targets reach 44 px on touch widths for the Compare chips, the profile secondary actions, the bookmark button and the family-view and time-scale disclosures. `tests/e2e/compare.spec.ts` guards the tab bar, the avatar size and the chip height.

### Species pages
- Authored species pages now cover the whole main path: 11 of the 18 taxa, including *Ardipithecus ramidus* and *Orrorin tugenensis*, with 16 newly verified publications (each record states how it was checked). `npm run audit:species-pages` passes for all eleven. The catalog runtime fingerprint was regenerated for the new content; the release number is unchanged.

### Fixes
- Migration globe: the Greenland ring was wound counter-clockwise, so d3-geo read it as "the whole sphere except Greenland" and flooded every continent and the ocean with land colour. The ring is reversed, the base colours live in `globePalette` and are tested for WCAG 1.4.11 contrast (>= 3:1), and routes get a dark casing so they stay readable over land and sea. `tests/migration-scene-geometry.test.ts` fails if any ring is inverted again.
- In-app navigation: the Journey "Back to atlas context" link and the search "See all results" link are `next/link` again (no full page reload). `tests/no-internal-anchors.test.ts` guards public UI.
- Sitemap: `lastmod` comes from each species page's `reviewedOn` date instead of "now", and `/about` is listed.
- Admin login: a process-wide tarpit slows every attempt after 10 recent failures (250 ms doubling to 5 s, at most 8 delayed attempts in flight, never a lock-out). Before, `adminLoginGlobalLimiter` was exported but unused, so with the default `TRUST_PROXY=0` failed logins were unlimited. `docs/ARCHITECTURE.md` now says what is enforced where.

### Species images (in progress)
- Fixed: the species header could show a specimen reconstruction (sapiens showed the Jebel Irhoud 1 face). The designated default portrait now wins, and specimen slots never stand in for a species.
- Fixed: visitor-facing labels no longer use data-model or QA wording ("dossier hero", "Record signal", "Source Intelligence", "CLAIM LEDGER", "Evidence rule", "Tree avatar distinct from the portrait").
- Fixed: on phones and tablets the species portrait used a 16:9 or 3:2 frame and cut the face off; it keeps the 4:5 frame now.
- Hand-off importer for the image package: creates CMS drafts only, with checksum verification, status-aware filtering, catalogued source URLs and an explicit generator record. Nothing is approved or published by the tool.
- Scene images sit beside their section; a live wide image becomes the species header banner (responsive, caption with class, credit and assumptions).
- Real reconstructions appear in the profile preview at full frame.
- Nothing is public yet: every reconstruction waits for a named human review. Visitors see only one neutral "Image in preparation" frame, in the header position, where a species has no approved picture yet.

### Migration atlas (map-first rebuild)
- Migration is now a full-width map stage. The 9-polygon sketch is replaced by real present-day Natural Earth coastlines drawn on a canvas (110m, with 50m when zoomed in), so islands, seas and all 27 registered sites sit where they belong. Corridors are generalized bands with a dark casing; evidence kinds differ by shape and colour; nearby sites cluster.
- The story has its own timeline: 6 scenes with equal width and a 7 s dwell, Play/Pause, speed, scene dots and camera that follows the scene (until you move it). The global slider gave the whole 60-5 ka dispersal under 4% of the track and Play crossed it in about half a second.
- Zoom reaches region level (up to 12x), with two-finger pinch, Ctrl/⌘+scroll, keyboard and a flat-map projection. Layers, a sites list and an "About this map" panel hold what used to be nine stacked blocks of text and controls. On phones the stage and the story dock fit in the first screen.
- The `time` URL parameter keeps two decimals in Migration (0.1 slider units is about 1.5 ka near the present); other modes are unchanged.
- The previous Migration view logged a React hydration mismatch (#418) on load in a real browser; the new one loads without console errors (checked in Chromium). The cause in the old view was not isolated.
- Accessibility: axe-core reports no violations in eight atlas states (WCAG 2.0 to 2.2 A/AA); the page keeps an `h1` while the hero is hidden; the brand link's accessible name contains its visible text.
- Continental shelf layer (on by default, switchable): Natural Earth bathymetry (public domain) shows the seabed shallower than 200 m today, which makes the Sunda and Sahul shelves, Beringia and the North Sea visible. Labelled everywhere as today's seabed, not a past shoreline; no sea-level reconstruction is drawn. The simplified files agree with the source on about 98.7% (coarse) and 99.5% (detailed) of 3,878 sea sample points on a 3 degree grid (`tools/geo/build-shelf.mjs`).
- Added dependencies `topojson-client` (runtime) and `topojson-server`, `topojson-simplify` (build tool only), plus types.
- Known follow-ups: past shorelines at a given moment, sea-level curve and climate layers (they need a global elevation grid and a curve that this environment could not download; ETOPO 2022 is CC0 and Spratt & Lisiecki 2016 is CC BY 3.0); more scenes and sites (editorial work); the old `.globe-*` rules in `globals.css` are now unused.

### Assets and metadata
- Cormorant Garamond and Inter are self-hosted through `next/font/local` (SIL OFL, licences in `app/fonts`). The tokens named them before, but nothing loaded them, so visitors saw system fallbacks.
- Added favicon, Apple touch icon, web manifest and Open Graph / Twitter cards. They are generated by `tools/brand/build.mjs` and contain no scientific claims.

### Repository
- Added `package-lock.json` (CI runs `npm ci`, which failed without it).
- Stopped tracking `.aistudio/` (Google AI Studio scratch media) and added it to `.gitignore`.

## 0.33.0

### Navigation and state
- The URL is the single source of explorer state (species, mode, time, site, comparison). Hash fragments survive, the header uses client-side links, and Back and Forward work.
- Header: Species, Journey, Evidence, About. Mode tabs: Tree, Timeline, Migration, Compare, as a keyboard-operable tablist. About is a real page.
- A header link pressed right after a tab change is no longer undone by a pending URL write.

### Species profile and pages
- The profile is always open on wide screens and a bottom sheet below 1024px. It has three tabs (Overview, Evidence, Lifestyle) and one primary action.
- On phones, the evidence, specimens, sources and sites panels of a species page and each debate fold into accordions. The source list shows four entries first.
- The scientific name is no longer repeated under the title, and the Compare action opens the comparison for that species.
- Heading levels on species pages are fixed (h2 above h3).

### Graph and lists
- All 18 species chips and 11 graph taxa select their own profile. Taxa outside the graph are labelled "Outside graph". Migration corridors are drawn for H. sapiens only.
- On phones the lineage is one flat list instead of the map, and the relation caption folds under "Why this line?".
- Graph avatars share one clip path.
- "Map range" is offered only for H. sapiens and for taxa that a registered site names.

### Comparison
- The comparison is an explorer mode (`mode=compare&cmp=…`), shareable by link. `/compare` redirects to it.
- The cranial scale runs from 300 to 1,800 cm³ and keeps every bar on its track. Genetics come only from sourced records. Date-range overlap is reported for every pair and is stated as dating only. At most three taxa can be compared, and nothing is removed silently.
- On phones the label column is narrow and sticks while the taxa scroll.

### Accessibility and responsiveness
- Text is at least 11px in every stylesheet. Standalone touch targets are 44px on touch widths (citation numbers inside sentences are exempt).
- The live announcement no longer repeats on every time tick.
- The phone hero is 160px tall.

### Content
- Journey chapters are built from each taxon's own data.
- The unsourced hero quote is removed, and the hero eyebrow and title live in the copy registry.
- Public media notes no longer carry administrator instructions.

### Maintenance
- About 180 CSS rules (80 unused class names) are removed, and `.hero` has one base definition.
- Error boundary around the explorer, a lockfile, `ALLOWED_DEV_ORIGINS`, and the fix plan pinned by SHA-256.

### Known gaps
- Authored species pages exist for two species only.
- The explorer payload is 290 KB before compression (45 KB gzip). Lazy-loading evidence data is not done.
- Safari and Firefox were not tested.
### 2026-11-30 — Phase 7 measurement and payload work

- Added a reproducible Chromium performance baseline (five-run medians, mobile CPU ×4/Fast 4G, desktop unthrottled) and a bootstrap payload report to CI artifacts. The run on `4652006886838884b89b8fe6db8fb01556945567` completed successfully. Pre-7.3 reference: home HTML 72.7 KB; species HTML 84.4 KB; the seven research arrays total 149.3 KB raw / 25.2 KB gzip in the built-in catalog. This diagnostic is JSON serialization, not React Flight, and does not include live CMS media/copy.
- The baseline recorded mobile TBT 191 ms on Compare and 115 ms on About; Migration was 221 ms and remains above the 200 ms budget. Home and species are graph-bearing routes and remain exempt under the frozen-graph owner decision. The baseline is a reference point, not phase acceptance.
- Began phase 7.3 by separating taxon-, atlas- and relationship-scoped research records from the initial client bootstrap. Search remains server-side; graph records and indexes are unchanged.
- The phase 7.3 payload diagnostic now measures the actual slim initial bootstrap separately from taxon, atlas and relationship projections; its comparison still retains the seven full-catalog research arrays. JSON sizes remain explicitly distinct from React Flight wire bytes.
- Corrected search after bootstrap slimming: the query panel now calls `/api/search`, which searches the full server-side catalogue and returns grouped display records, including sites, specimens, sources and publications. Added an end-to-end regression test using the Dmanisi/D2282 records.
- Taxon evidence records are now requested only when the profile's Evidence tab or the dedicated Evidence view opens. A compact `taxaWithMappedSites` ID summary preserves the existing Map range action without restoring the site records to the initial payload.
- Split search, Compare, Journey, relationship-table and profile Evidence panels into interaction-triggered chunks. The five-run performance artifact now records each loaded script chunk's URL path and transferred bytes to support targeted bundle analysis.


### 2026-12-12 — Phase 7.1 tracked baseline and regression-test alignment
- Promoted the five-run Chromium artifact from Performance baseline run #112 (artifact ID `16624455312`) into `tests/perf/baseline.json`. It is tied to commit `d3cb632776eb3bb13458102eab9c638386b2a3c5`, Linux x64 / AMD EPYC 7763 / Node v22.23.5, with five-run medians and all eight approved scenarios. The measured app code is identical to current `main` HEAD `fdb8c20`; the intervening commit only corrected a JavaScript test syntax issue.
- Updated the duplicate performance-budget test to match the explicit frozen-graph boundary: Home and Species TBT remain visible in the baseline, but only non-graph mobile routes (About, Compare, Migration) are gated below 200 ms until graph changes are explicitly reopened.
- Current mobile TBT medians: Home 220 ms (20 ms over target), Species 184 ms, Migration 172 ms, Compare 144 ms, About 111 ms. Phase 7.2 remains open; no performance acceptance is claimed for Home.
- The owner-pinned fix plan remains byte-identical; this measured progress is recorded here until an explicit owner decision authorizes refreshing its SHA-256 pin.

### 2026-12-12 — Species media delivery regression checks
- Added Chromium E2E coverage that decodes all 18 species navigator thumbnails and the default Inspector portrait, checks all 11 SVG tree-icon asset URLs return HTTP 200, and verifies the Neanderthal dossier portrait decodes.
- The tests intentionally describe the built-in media as schematic placeholders. A successful load proves asset delivery, not scientific authenticity; real fossil photographs/reconstructions still require source, licence, credit and review metadata.


### 2026-12-12 — Media asset reference integrity
- Extended `audit:media` to cross-check every local media source and every local variant against both the on-disk `public/assets` tree and `public/assets/asset-manifest.json`. Missing files, paths escaping the assets directory, and unregistered variants now fail `qa:release` before browser tests.
- This complements the browser E2E checks for all 18 navigator thumbnails, all 11 graph icons, the default Inspector image and the Neanderthal dossier portrait.


### 2026-12-12 — Species stone-tool content completion
- Expanded the *Homo habilis* stone-tools section with Oldowan core-and-flake technology, the OH 65 / OLAPP association, and the current uncertainty over toolmaker attribution. It does not claim that association proves *H. habilis* made every Oldowan assemblage.
- Expanded the Neanderthal section with regional Mousterian variability, Levallois and Quina/discoidal systems, the Skhul early-*H. sapiens* caveat, and the experimental debate over birch-tar adhesives.
- Expanded the *Homo sapiens* section beyond Jebel Irhoud to cover Still Bay bifacial points and Howiesons Poort backed tools, with site- and period-specific wording rather than a universal toolkit claim.
- Added nine verified publication records and regression tests for these distinctions. The stone-tool sections were already present on all 11 species pages; this change fills content gaps rather than duplicating sections.
- Actual tool photographs/artefact plates are still absent from the published asset manifest. Existing L1–L3 slots remain governed by specimen/source and licence checks; no AI-generated image is presented as a real archaeological artefact.


- Refreshed `public/assets/catalog-runtime-manifest.json` from the canonical runtime metadata after adding the nine verified references; fingerprint is `495475cd2fde21e2e8b661e4c99402e7`, and the publication count is 124.


### 2026-12-12 — Licensed lithic source pipeline
- Extended the image hand-off parser to recognise L1–L3 slot ids.
- Separated archaeological evidence availability from the fossil specimen registry: documented lithic slots can be prepared when a taxon's fossil record is incomplete. This opens Heidelbergensis tool slots without unblocking fossil portraits.
- Changed L1 from the misleading `behavior` role to `gallery`; matched key-tool image frames to five source photographs' native aspect ratios to prevent destructive centre crops.
- Added five source-verified Wikimedia Commons artefact records and a class-C-only importer. It validates licence, credit, provenance and dimensions; records a SHA-256 at download time; creates CMS drafts only and never publishes.
- Added source-record links to populated species-image captions. Real photographs still enter the public site only through the CMS.

