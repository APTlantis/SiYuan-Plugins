# Changes

## 0.1.2 — 2026-10-14

Validate each saved destination before conversion and again before publication. Missing or closed notebooks now produce recovery guidance before uploads or document writes. Retries retain the original destination and checkpoints; changing Configuration affects new jobs. Reject conflicting job/publication destinations. No installed workspace was changed by this repair.

## 0.1.1 — 2026-10-13

PDF/Office repair: strip copied quotation marks from executable paths (including saved settings), allow dependency probing before worker setup, provide explicit core-worker setup in Configuration, prefer the LibreOffice console executable, and refuse visual imports missing their required runtime or rendered companions. Presentations show slide groups before text; new overviews show page/slide 1. Preserve UTF-8 across worker stream chunks and reuse existing virtual environments during setup. Actual installed desktop acceptance remains pending; package tests and worker evidence are recorded separately.

## 0.1.0 — 2026-10-12

Initial private Windows artifact import package: reviewed file/folder queue, originals, page/slide previews, structured extraction, OCR, optional offline transcription, dedicated catalog, durable retries, protected generated content and explicit revisions. Experimental pending installed desktop acceptance.
