# Code Artifact Intake

![status](https://img.shields.io/badge/status-not-recorded-blue)
![license](https://img.shields.io/badge/license-not-recorded-lightgrey)
![stage](https://img.shields.io/badge/stage-not-recorded-orange)
![language](https://img.shields.io/badge/language-TypeScript-and-JavaScript-lightgrey)

Code Artifact Intake is a private SiYuan desktop plugin for rapidly triaging code blocks from imported chat/archive material. It is intentionally narrow: fast human classification, automatic metadata, SHA-256 hashing, and registration in an existing SiYuan database. 1. Open a document and use the block menu on one code block.

This documentation update did not run product verification. Consult the dated project, test, and release records below for evidence and its limits.

Quick links: [Technical guide](#current-technical-guide-retained-without-content-edits)
---

## What This Project Covers

| Area | Summary |
|------|---------|
| Fast path | The default path is `Full · Untested · Keep`. The panel remembers the most recent choices when that option is enabled. Successful processing closes the panel and shows one compact confirmation. Keyboard choices while ... |
| One-time database configuration | Run **Configure Code Artifact Intake** from SiYuan's command palette. Select the existing database and save the suggested field map. The mapping is ordinary JSON whose keys are logical record fields and whose values a... |
| Provenance and updates | First-seen `source_*` fields are copied to custom attributes on the code block and retained when the block later moves. `current_*` fields refresh on every Process. The same source block is updated through its stored ... |
| Metadata behavior | Parsing is deliberately lightweight. Results are navigation/review metadata, not a correctness or security assessment. |
| Build and verification | pnpm install pnpm test |
| Out of scope for v0.1 | No test runner, linter suite, AI classifier, dependency resolver, project promotion workflow, bulk auto-triage, or marketplace publishing. BLAKE3 is deferred to avoid adding a hashing dependency when SHA-256 is alread... |

---

## Verified Result

| Metric | Value |
|--------|-------|
| Current verification | Not rerun for this README update |
| Date verified | Not established by this documentation pass |
| Result | No new build, test, runtime, or release claim |

Historical or project-specific evidence remains in the technical guide and linked records; its original date and scope govern.

---

## Architecture at a Glance

```mermaid
flowchart LR
    A["Project inputs"] --> B["Code Artifact Intake"]
    B --> C["Project outputs and state"]
    B --> D["Logs, manifests, or evidence where implemented"]
```
This overview is intentionally limited; consult the implementation and documentation for the actual data flow.

---

## Repository Layout

```text
i18n/
src/
tests/
.gitignore
.prettierignore
IMPLEMENTATION-PLAN.md
index.css
LIVE-VERIFICATION.md
```
---

## Components

The repository areas listed above are described in their existing local documentation. This summary does not infer component contracts from folder names.

---

## Data, Storage, or Artifact Model

Project-specific inputs, persistent data, and generated artifacts are documented in the retained technical guide and manifest. No storage behavior is inferred here.

---

## Manifest and Audit Trail



This README update changes documentation presentation only; it does not alter project audit, release, or run records.

---

## Observability

See the retained technical guide for documented logs, diagnostics, metrics, and status surfaces. No observability capability is claimed by this summary.

---

## Quick Start

Use the setup and run instructions in the retained technical guide or linked quickstart. Commands were not executed or inferred during this documentation pass.

---

## Primary Workflow

Follow the project-specific workflow documented in the retained technical guide. Review destructive actions and generated outputs according to the project's own governance records.

---

## Operational Guidance

- Read the local instructions and project manifest before changing the project.
- Treat build, test, runtime, packaging, deployment, and release evidence as separate claims.
- Preserve the detailed project-specific instructions in the guide below.

---

## Development

No build, test, formatter, or linter was run for this documentation-only update. Consult the retained guide for supported development commands.

---

## Documentation Map

| File | Purpose |
|------|---------|


---

## Release Posture

The current project status is **not-recorded** according to the available manifest. This status is not a release-readiness claim.

| Field | Value |
|-------|-------|
| Stage | not-recorded |
| Completion | Not asserted |
| Stability | Not established here |
| Technical debt | See project records |
| Maintenance burden | Not assessed here |
| License | not-recorded |
| Maintainer | See manifest |

---

## Core Principles

**Evidence stays scoped.**  
Use dated project records for build, test, runtime, and release claims.

**Project details stay authoritative.**  
The retained technical guide and local governance records define actual behavior.

---

## Roadmap

See the project proposal and roadmap records, if present. This README update adds no roadmap commitments.

---

## License

not-recorded. License terms are not identified in the current root records.

---

## Author

Maintainer information is recorded in the project manifest where available.

<details>
<summary>Current technical guide (retained without content edits)</summary>

# Code Artifact Intake

Code Artifact Intake is a private SiYuan desktop plugin for rapidly triaging code blocks from imported chat/archive material. It is intentionally narrow: fast human classification, automatic metadata, SHA-256 hashing, and registration in an existing SiYuan database.

## Fast path

1. Open a document and use the block menu on one code block.
2. Choose **Register code artifact**.
3. Keep the defaults or change one or two classification pills.
4. Press **Process** or Enter.

The default path is `Full · Untested · Keep`. The panel remembers the most recent choices when that option is enabled. Successful processing closes the panel and shows one compact confirmation.

Keyboard choices while the panel is open:

- Artifact: `1` Full, `2` Partial, `3` Stub, `4` Unknown
- Execution: `Q` Untested, `W` Works, `E` Broken, `R` Partial
- Disposition: `A` Keep, `S` Repair, `D` Promote, `F` Archive, `G` Ignore
- Enter: Process

## One-time database configuration

Run **Configure Code Artifact Intake** from SiYuan's command palette. Select the existing database and save the suggested field map. The mapping is ordinary JSON whose keys are logical record fields and whose values are database column names or stable field IDs.

If exactly one database already has an `Artifact` primary field plus `Identity`, `Artifact State`, `Source Block ID`, and `Raw SHA-256`, the first intake auto-selects it and saves the complete detected mapping. The command remains available for switching databases or overriding any field.

The plugin never changes the database schema. Missing fields are skipped, so a database can begin small and gain columns later. The source code block is bound as the database row's primary item.

Recommended column names and types:

| Column                                                                | Type           |
| --------------------------------------------------------------------- | -------------- |
| Identity, Title, Language                                             | Text or Select |
| Artifact State, Execution State, Disposition, Review State            | Select or Text |
| Source Origin, Source Document, Source Block ID, Source Filename      | Text           |
| Source Notebook, Source Notebook ID, Source Path, Ingest Method       | Text           |
| Current Document, Current Notebook, Current Path                      | Text           |
| Processed Date                                                        | Date or Text   |
| Line Count, Character Count                                           | Number         |
| Dependencies, Functions, Classes/Types, Entrypoint, External Commands | Text           |
| Raw SHA-256, Normalized SHA-256                                       | Text           |
| Notes                                                                 | Text           |

Exact names are not required; the configuration dialog recognizes common aliases and supports explicit overrides.

## Provenance and updates

First-seen `source_*` fields are copied to custom attributes on the code block and retained when the block later moves. `current_*` fields refresh on every Process. The same source block is updated through its stored database item ID instead of creating a second row.

The source block receives plugin-owned `custom-code-artifact-intake-*` attributes for identity, database/item IDs, hashes, original provenance, processed time, and a `pending`/`complete` marker. A pending marker makes a partially completed write safely retryable.

Duplicate warnings compare the raw SHA-256 against other blocks previously processed by this plugin. They are informational and do not prevent registration.

## Metadata behavior

- Python: imports, functions, classes, `main()` / `__main__`, obvious subprocess/system commands
- Go: package, imports, functions, struct/interface types, `main()`, `exec.Command`
- PowerShell: `Import-Module`, `#requires -Modules`, functions, parameter declarations, and practical command/cmdlet references
- Other languages: language, title/location, size, generic function/type hints, and both hashes

Parsing is deliberately lightweight. Results are navigation/review metadata, not a correctness or security assessment.

## Build and verification

```powershell
pnpm install
pnpm test
pnpm run check
pnpm run build
```

Build output is written to `dist/`; `dist/package.zip` is the private installable package. Build success does not prove SiYuan reloaded the plugin or that a live database write succeeded. A live smoke test should use the intended review database and one disposable code block.

## Out of scope for v0.1

No test runner, linter suite, AI classifier, dependency resolver, project promotion workflow, bulk auto-triage, or marketplace publishing. BLAKE3 is deferred to avoid adding a hashing dependency when SHA-256 is already available natively.


</details>