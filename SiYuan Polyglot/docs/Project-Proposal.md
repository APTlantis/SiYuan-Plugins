# SiYuan Polyglot — Project Proposal

| Field | Value |
|---|---|
| Project | SiYuan Polyglot |
| Type | Host-loadable package |
| WGS class | `siyuan-plugin` |
| Lifecycle | planning |
| PPS posture | personal |
| PPS readiness | draft, with the local v0.1.0 build authorized |
| Target | v0.1.0 |
| Theme | Format-aware documents within an existing knowledge workspace |
| Governing standards | PPS for planning, WGS for workspace registration, LDS for package delivery |
| Date | 2026-12-05 |

## Problem statement
The operator generates predominantly Markdown documents, but TOML is the predominant non-Markdown format, including project manifests and configuration artifacts. Importing TOML into SiYuan currently requires manual Markdown code fences or another conversion step. This makes routine ingestion unnecessarily laborious and obscures the distinction between a source document and prose containing a code sample. Opening TOML should feel like opening a TOML file in a source editor, not like editing a Markdown page that happens to contain TOML.

## Mission statement
SiYuan Polyglot extends SiYuan's notebook workflow with format-aware source documents, beginning with TOML, so the operator can import, organize, view, edit, preserve and export structured text without manually converting it into Markdown. It retains SiYuan as the knowledge-management host and introduces only the source-editing capabilities necessary to represent additional formats honestly.

## Operational personas
- Developer / power user: imports and edits generated manifests and configuration files alongside ordinary project notes.
- Archivist: preserves original structured text and its notebook context for later retrieval.
- Maintainer / implementation agent: adds supported format handlers without changing existing Markdown behavior.

## Design boundaries
TOML is the only additional format required for v0.1. Markdown remains on its native editing path. JSON is a confirmed future interest, not a current requirement. See [Scope-Boundary.md](Scope-Boundary.md).

## Technical direction
Use a SiYuan frontend plugin and a dedicated source editor, preferably CodeMirror 6 with its TOML language mode. TypeScript is the proposed implementation language, consistent with the host plugin sample; no kernel fork is intended. Associate each source document with a durable SiYuan document identity. Prefer a plugin-managed raw source file and native document anchor, subject to persistence and recovery tests. A native code-block-backed source editor is an acceptable fallback if it preserves the source contract and the format-aware experience. A plain wrapped code block alone is not the intended completion target.

A minimal format dispatch boundary should separate extension recognition, language/editor configuration, and persistence. It does not require a public extension API or a general-purpose plugin framework. Use explicit import and open actions if the host does not expose a supported interception hook; do not patch the native importer or rely on fragile DOM interception merely to imitate native behavior.

## Constraints
- Local-first operation; no required cloud service, AI, or external account beyond ordinary host requirements.
- No modification of the SiYuan kernel or destructive changes to existing documents.
- Preserve source text, including comments, ordering, whitespace and line endings; no implicit parse-and-reserialize operation. Define supported encoding explicitly at the feasibility gate.
- Source files on the importing filesystem remain untouched. Plugin disablement/uninstallation must have a documented recovery path.
- One authoritative stored representation per document; any searchable mirror is derived and must not silently become a second editable authority.
- Windows desktop is the initial verification environment; other platforms are not promised.

## Success and failure criteria
Success is a recoverable TOML import → notebook identity → syntax-aware edit → save → reopen → TOML export workflow, with batch import and host theme compatibility. Unchanged supported files round-trip byte-for-byte. See [Success-Criteria.md](Success-Criteria.md).

Stop or revise the proposal if supported host integration cannot deliver a durable document identity and safe source editing; if the design requires a kernel fork; if saves or recovery can silently lose content; or if the workflow remains dependent on manual wrapping. A limitation in native content indexing or automatic tab redirection alone is not failure if disclosed and a practical supported workflow remains.

## Relationships and dependencies
SiYuan is the external host, not a project to replace. Logos-And-Theming is a related project with existing CodeMirror theme outputs; reuse is optional and no dependency is imposed. No dependency on the prior SiYuan fork concept. External dependencies: SiYuan plugin API, CodeMirror 6 and TOML mode, package tooling; a TOML parser only if needed for optional diagnostics.

## Risks and roadmap
Phase 0 scoped the work to a bounded host-integration experiment. The local delivery artifact is a SiYuan plugin ZIP governed by LDS. See the [risk assessment](Risk-Assessment.md), [roadmap](Roadmap.md), and [library interface note](../Library-Interface-Note.md).

## Decision provenance and unresolved matters
On 2026-12-05 the operator chose TOML-first import, a dedicated source editor, and native notebook association. JSON remains a future format. The initial proposal treated the storage location, tree-click redirection, CodeMirror integration, supported host version, theme mapping and DRS applicability as hypotheses. The project license and public distribution channel remain unassigned.

Phase 0 implementation and test evidence is recorded in [Phase 0 verification](Phase-0-Verification.md). The readiness decision remains draft.

The operator authorized the local v0.1.0 build on 2026-12-05 after Phase 0 review, confirmed native desktop acceptance in the Library workspace, and approved registration in the existing SiYuan Plugins group with LDS as the delivery standard. The artifact and acceptance evidence are in the [build record](v0.1.0-Build-Record.md).
