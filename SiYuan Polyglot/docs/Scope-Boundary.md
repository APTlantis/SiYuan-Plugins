# Scope Boundary — v0.1.0

## Inside the fence
- Recognize `.toml`; import a file or a selected directory tree of TOML files without manual Markdown conversion. Preserve relative hierarchy or explicitly report collisions and skipped entries.
- Establish a stable notebook document identity, title and placement for each imported document.
- Open a full-document source editing surface with TOML highlighting, line numbers, ordinary editing, undo/redo and search; preserve native Markdown behavior.
- Save and reopen source, export as TOML, and support an understandable recovery route if the plugin is unavailable.
- Match the active SiYuan theme sufficiently for readable light/dark editing; no requirement to reproduce every custom palette token.
- Keep a small format-handler boundary so TOML-specific behavior is not hardwired throughout the plugin.

## Outside the fence
JSON, YAML, XML, INI and other source formats; cross-platform/mobile certification; native full-text indexing of raw source; full language server integration; schema-driven forms; live external-file synchronization; bidirectional filesystem mirroring; public plugin SDK; AI features; custom notebook kernel; wholesale changes to Markdown importing; Bazaar publication unless separately selected.

## Non-goals and prohibited drift
This is neither a general-purpose IDE nor a replacement for SiYuan. Do not transform TOML into rendered Markdown prose or automatically normalize its formatting. Do not add formats just to demonstrate extensibility. A dedicated editor backed by a native block may satisfy the mission; manual or automated code fences as the only editing surface may not.

## Integration flexibility
Automatic native tree-click redirection is preferred, not a release blocker. A clear plugin action opening the corresponding source editor is acceptable. Notebook-level organization and recoverability are required; native indexing of source content is not. Existing host synchronization behavior must be investigated and documented, but unsupported cross-device synchronization is not promised. Changes affecting ownership, storage safety, or the v0.1 completion contract require proposal review.
