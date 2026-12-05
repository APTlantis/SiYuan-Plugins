# Success Criteria — v0.1.0

## Completion shape
A complete narrow vertical slice for TOML within SiYuan desktop, usable for the operator's routine import and retrieval workflow. The current target is not a multi-format product. All required outcomes below must be verified; no score is assigned before evidence exists.

| ID | Required outcome | Acceptance evidence |
|---|---|---|
| SC-01 | Import TOML directly, individually and in a selected directory tree, with no manual fences. | Demo with nested folders, same-name files in separate folders, and explicit collision/skipped-file reporting. Original inputs unchanged. |
| SC-02 | Imported documents retain stable notebook identity and are discoverable by title and placement. | Close and restart host, relocate entry within supported workflow, reopen corresponding source; no orphan or wrong-file association. |
| SC-03 | A dedicated TOML editor is usable. | Highlight comments, tables, keys and values; line numbers, edits, undo and search work; readable active light/dark themes. |
| SC-04 | Source saves durably and exports faithfully. | Hash equality on untouched supported UTF-8 fixtures (LF, CRLF, comments, Unicode, multiline strings, final newline variants; BOM policy explicit). For edited files compare expected text and bytes after reopen/export. Unsupported encodings rejected safely. |
| SC-05 | Failures do not silently destroy or overwrite content. | Simulate interrupted/failed save, duplicate import, plugin disable/re-enable and recovery; verify original or last committed source remains recoverable. Dirty close gives explicit save/discard/cancel or equivalent protection. |
| SC-06 | Existing Markdown workflow is unaffected. | Import, open and edit ordinary Markdown with and without plugin; verify normal host path and no unsolicited mutation. |
| SC-07 | Future formats have a bounded entry point. | Inspect code for separate dispatch and TOML handler responsibilities; no JSON implementation required. |
| SC-08 | Operator can install, use, recover and remove the plugin within documented limits. | Reproducible local package, host version recorded, short workflow and storage/recovery notes; known search/sync limitations disclosed. |

## Failure criteria
Silent loss, wrong-document saves, unintentional source normalization, an unavoidable kernel fork, or continued manual code wrapping invalidate the proposed target. If preferred raw storage is unsafe, evaluate the code-block-backed dedicated editor against the same tests; do not relax the source integrity contract without proposal revision.

## Completion versus evolution
Completion findings are failures of SC-01–08 or unresolved applicable release controls. Evolution findings include JSON support, native raw-source indexing, richer validation, deeper theme integration, automatic tree interception and wider platform coverage. These do not reduce completion once the declared target is satisfied.
