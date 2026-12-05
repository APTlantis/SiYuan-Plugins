# Code Artifact Intake v0.1 — implementation plan

## Outcome

A private, desktop-first SiYuan plugin that turns one selected code block into one configured database record with human triage, deterministic metadata, SHA-256 hashes, and durable provenance.

## Bounded v0.1 scope

- [x] Add a code-block context-menu action and active-block command.
- [x] Keep the intake panel compact with `Full / Partial / Stub / Unknown`, `Untested / Works / Broken / Partial`, and `Keep / Repair / Promote / Archive / Ignore` choices.
- [x] Default to `Full · Untested · Keep`; optionally remember the last choices.
- [x] Extract raw source, language, document/notebook context, title/filename, size, dependencies, functions, classes/types, entrypoint, and external commands where practical.
- [x] Provide lightweight Python, Go, and PowerShell parsing plus generic fallback metadata.
- [x] Compute raw and normalized SHA-256 in the renderer with Web Crypto.
- [x] Preserve first-seen provenance separately from current document/path.
- [x] Add or update one row in a selected existing SiYuan database through documented kernel APIs.
- [x] Resolve database fields by configurable names or key IDs and skip missing/unsupported fields.
- [x] Auto-select one unambiguous database with the intake schema while retaining manual configuration.
- [x] Mark the source block with its database item ID, identity, hashes, provenance, and processing state for idempotent reprocessing.
- [x] Warn when another plugin-processed block has the same raw hash.
- [x] Provide keyboard choices and an Enter-to-process path.
- [x] Keep notes optional and collapsed.
- [x] Create and read back the user-authorized live database schema without adding synthetic artifact rows.
- [ ] Perform the first end-to-end registration from an operator-selected code block after plugin installation.

## Explicit deferrals

- Test execution, linting, static-analysis scoring, AI classification, dependency resolution, promotion/copy workflows, and BLAKE3.
- Automatic database creation or schema mutation. v0.1 selects an existing database and never adds/removes/reorders its fields.
- Bulk processing. v0.1 optimizes one-artifact human review rather than bypassing it.

## Exit checks

- Unit tests cover the three focused parsers, normalization/hashing, identity/filename extraction, field matching, and typed database values.
- TypeScript strict check passes.
- Production bundle and private `package.zip` build successfully.
- Live smoke remains a separate authorization boundary because it writes a row and block attributes into the active SiYuan workspace.
