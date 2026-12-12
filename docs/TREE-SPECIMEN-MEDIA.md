# Main-path tree specimen media

This document describes the source-controlled media pipeline for the 11 taxa on the main evolutionary path. It does not change the evolutionary graph's layout, node positions, labels, or interactions.

## Source register

The authoritative source register is `tools/images/tree-specimens.json`. Each entry records:

- taxon, tree slot and specimen-catalog ID;
- specimen reference used in the public credit and CMS metadata;
- Wikimedia Commons file page and direct source file;
- creator, exact Creative Commons/CC0 license and license URL;
- linked scientific source record;
- evidence class, media kind, alt text and scientific caveats.

The two scan/reconstruction-style images (Ardi and AL 444-2) are explicitly labelled as reconstructions/renderings, not direct fossil photographs. Museum display photographs of OH 16 and D2282 remain review-required because the Commons descriptions do not settle whether the displayed objects are originals or casts. Neanderthal 1 is a partial calvarium. Orrorin is represented by the BAR 1002'00 proximal femur; no cranium or face is invented.

## Image preparation

The importer downloads only from `upload.wikimedia.org`, verifies the Commons page and approved license, checks the image format and size, and contains the full source image in a neutral 512×512 frame. It does not synthesize, erase, or reshape anatomical content. The original source URL, creator, license, scientific source ID and source SHA-256 are retained in the CMS metadata/note.

## Safe import

Run a network/source validation first:

```bash
npm run images:build
npm run images:import-tree -- --dry-run
```

When the local CMS database and media directory are ready, import the assets as drafts:

```bash
CMS_DB_PATH=.cms-data/cms.sqlite CMS_MEDIA_DIR=.cms-data/media npm run images:import-tree -- --write
```

The importer is idempotent: if a slot already has a media record, it skips it and never overwrites the existing record. It creates CMS records with `status=draft`, `publicationStatus=review-required`, and `rightsStatus=clear`. It never approves or publishes an image.

After import, sign in to the local admin panel, open **Image slots**, inspect each image and its attribution/scientific notes, and approve/publish only after human review. The site does not need a public domain for this process; a local development server and local CMS storage are sufficient.

## Review requirements

- Confirm the photographed museum display object for OH 16 and D2282 before describing either as an original fossil or a cast.
- Preserve the reconstruction/rendering label for Ardi and AL 444-2.
- Preserve the partial-calvarium label for Neanderthal 1.
- Keep Orrorin's tree icon as a femur image; S04/S05 cranial views are marked not applicable.
- Keep the Kabwe 1 date (~299 ± 25 ka) and contested taxonomic assignment visible in its species context.
- Re-check the source page and license before replacing any manifest entry.

The CI workflow `Verify tree specimen media` runs the importer in dry-run mode when the source manifest or pipeline changes. It does not write to a user's CMS database.
