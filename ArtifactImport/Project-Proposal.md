# SiYuan Artifact Import Proposal

## Project Type
Private SiYuan plugin package with companion conversion worker.

## Responsibility Posture
personal

## Readiness Level
ready for implementation; runtime acceptance remains separate.

## Governing Standards
PPS proposal, WGS registration, LDS package/interface, CTS worker/setup, ARHS package hashes.

## Problem Statement
Attachments alone do not make presentations, scans, books, spreadsheets, and media usable as searchable annotated artifacts.

## Mission
Preserve originals and create visual, searchable SiYuan companions with stable provenance and one bound catalog row.

## Design Boundaries
Local Windows desktop. Reviewed manual and recursive folder queues. Native SiYuan API writes. OCR and optional local speech recognition. No watching, cloud conversion, macro execution, automatic model downloads, or source mutation.

## Success Criteria
Original hash retained; extraction ordering and navigation preserved; bounded tables; persistent retry; annotations survive; shipping package contains worker/setup bytes; live evidence explicitly scoped.

## Failure Criteria
Lost originals, silent extraction omissions, duplicate retry writes, overwritten user edits, false runtime claims.

## Constraints
External Pandoc, Tesseract, LibreOffice, FFmpeg and Python dependencies are explicitly checked. Transcription off by default. English OCR default. Preview fidelity depends on fonts/renderers.

## Risks
Office layout drift: retain original and test actual decks. Interrupted API writes: deterministic paths and durable checkpoints. Unsafe linked content: stage local resources and strip active/remote markup. Large artifacts: stream hashes, group output, and serialize jobs.

## Roadmap
1. Governed package and worker contracts.
2. Conversion adapters and reviewed queue.
3. Durable API publication and catalog.
4. Automated fixtures, native acceptance, private package.

## Version Milestone Sketch
v0.1: all planned families, local extraction and optional transcription; complete endpoint only after native acceptance. v0.2: future watches or expanded automation require a new decision.
