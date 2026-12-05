# Experimental interfaces

## Public API Surface

Consumer: SiYuan Windows desktop, minimum 3.8.4. Plugin identity/folder: `artifact-import`. Private package, no public stability promise.

## Stability Level

experimental

## Versioning / Breaking-Change Policy

Version 0.1.2 is private and experimental. Protocol schema 1 changes must update worker, frontend, tests, and recovery documentation together. Existing stored publication checkpoints must not be silently discarded. Missing or closed notebook destinations are rejected before conversion/publication; retries keep their original destination.

## Extension Contracts

Worker protocol: one JSON request line `{id, action, ...}`; JSON lines `{id, event: progress|result|error, ...}`. Actions: `probe`, `discover`, `convert`. Conversion returns source SHA-256, title, metadata, staged assets and ordered Markdown sections using `artifact-asset:<id>` placeholders. No vault credentials cross this interface. Worker dies with plugin; cancel terminates its process tree.

Publication state: plugin data files retain queue, source hash, destination, uploaded asset paths, created document IDs, canonical read-back hashes and catalog item IDs. Publication only appends generated revisions when protected content differs; annotations are separate.

SiYuan attribute-view calls are internal/version-sensitive and isolated in `src/catalog.ts`. Native verification is required before compatibility or release claims.

## Known Consumers

Private SiYuan Windows desktop operators; native API acceptance uses an isolated 3.8.6 kernel.

## Companion Crates

No Rust crates. Python worker and setup script are companion tooling under CTS; primary deliverable remains the SiYuan package under LDS.

## Known Gaps

Actual installed desktop UI acceptance remains distinct from kernel and DOM tests. Document-format fidelity depends on renderers and local fonts; see VERIFICATION.md.
