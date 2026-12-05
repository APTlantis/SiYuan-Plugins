# Verification — 2026-10-13

## Notebook repair — 2026-10-14 (0.1.2)

Read-only inspection of T workspace storage confirmed 40 failed jobs targeting a notebook directory no longer present there. All 40 have uploaded-asset checkpoints and no saved document IDs; an attempted create is not proof that no document was ever created. The selected Configuration notebook differs from those job destinations. Missing/closed destination guards and conflicting-checkpoint regression checks were added. TypeScript checks, 16 frontend tests, 18 Python tests, production build and ZIP verification passed using installed local binaries (Corepack pnpm could not reach the registry). This package is not installed; recovery of the original notebook and actual desktop retry remain unverified. Check receipts: `reports/notebook-repair.json` and `reports/package-check.json`. Parent navigation and project identity are unchanged, so extended registration needs no update.

Private experimental package 0.1.1. Document imports are the current priority. Installation and acceptance in the user's running Windows desktop remain pending and are not established by these build results.

## Repair evidence

Read-only inspection found quoted Python/tool paths in saved settings and no PDFium/Pillow in the selected system Python. The installed package also differs from the development package. Neither workspace's queue retained failed-job messages, so the precise earlier error sequence cannot be reconstructed.

The repair normalizes saved and newly entered executable paths, makes dependency probing usable before setup, adds an explicit core-worker setup action, requires visual dependencies before conversion, and rejects presentations whose rendering fails. New visual overviews show page/slide 1, and presentations list visual slides before extracted text. Existing annotations remain user-owned.

## Current checks

- Strict TypeScript, production build and package inspection: see `reports/package-check.json`.
- Python unittest: 18 checks covering PDF page groups, scanned OCR, formula labels, captions, original preservation, source-change refusal, safe archives, retries, quoted executable paths, absent PDFium and failed slide rendering.
- TypeScript/packaged UI: 14 checks covering publication/retry recovery, annotations, edited generated content, revisions, interrupted uploads, cancellation, commands, saved path repair, explicit setup and dependency gating.
- Real PDF/PPTX worker protocol: `reports/visual-repair.json`. Two PDFs and three PowerPoint decks from the selected folders produced 27 numbered preview images with unchanged source hashes. Three presentations produced 21 slides and separate ordered text/notes companions. Quoted Python, Pandoc and installed LibreOffice console paths were exercised through the real TypeScript worker bridge.
- Additional generated format smoke: `reports/format-smoke.json`; DOC/DOCX/ODT/RTF, EPUB/FB2, ODS/XLSX and XLS. XLS records the stored-values/formula limitation explicitly.
- Fresh extracted-ZIP setup: `reports/setup-smoke.json`; the real TypeScript setup bridge accepted a quoted bootstrap Python path, repaired an interrupted environment's missing pip, installed all pinned core dependencies and successfully probed them. The environment contains no faster-whisper. Initial sandbox-only ensurepip failure was resolved by running the same isolated setup outside the restricted sandbox; no installed plugin was changed.

## Earlier native and visual evidence

`reports/native-2026-10-12.json` preserves earlier isolated SiYuan 3.8.6 API evidence: five bound rows, downloaded original hash verification, search results, retry without duplicate documents, annotation/catalog-note preservation, edit protection, revisions and kernel restart persistence. This is historical baseline API evidence; it does not test the newly added setup button in an installed desktop plugin.

An isolated browser editor displayed the earlier brand-guideline slide import with numbered images and text. The first three image elements had loaded; later images were lazy-loaded. A current generated CityHall slide was visually inspected and retains its shapes, colors and text. These checks do not establish pixel fidelity across whole decks, Office fonts, animations or every native desktop interaction.

Earlier EPUB, captioned/uncaptioned media and a short offline CPU/int8 multilingual-small transcription passed conversion checks. Audio/video expansion is deferred behind document acceptance. Transcription stays off by default.

## Remaining acceptance

Install the reviewed 0.1.1 ZIP explicitly, set up its local core environment, and run actual desktop PDF/PPTX imports. Check the overview preview, all page/slide image links, originals, searchable text, notes and catalog entries; retry/restart through the plugin UI. Earlier text-only artifacts should use their saved job's Retry or New extraction revision. A job whose checkpoint was deleted requires a separate reviewed recovery decision to avoid overwriting annotations.

No marketplace publication, automatic installation or production-workspace document mutation is claimed. Minimum manifest version 3.8.4 remains untested; baseline API acceptance used 3.8.6. Parent registration remains accurate and needs no further structural change for this repair.
