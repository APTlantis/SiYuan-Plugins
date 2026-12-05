# SiYuan Polyglot interface note

## Public API Surface

SiYuan loads the `siyuan-polyglot` package from `plugin.json`, the bundled `index.js` entry, and `index.css`. The package declares SiYuan 3.8.12 as its minimum host and targets the Windows desktop and Windows-hosted browser frontend. Node.js 24 and npm build the ZIP. The installed package runs inside the SiYuan host.

The operator-facing interface covers TOML file and directory import, opening the source editor from the document tree, saving, recovering drafts, and exporting TOML. [Plugin guide](plugin/README.md)

## Stability Level

`experimental`. The verified compatibility target is SiYuan 3.8.12 on Windows. The host supplies the plugin API. Internal TypeScript modules are implementation details.

## Versioning / Breaking-Change Policy

The package uses `MAJOR.MINOR.PATCH` versions. A change to the minimum SiYuan version, document identity mapping, stored source layout, or TOML round-trip behavior requires a compatibility and recovery note in the build record. Pre-1.0 interface changes may occur. Any storage change must preserve recoverability of sources and drafts created by existing versions.

## Extension Contracts

SiYuan provides the plugin lifecycle, a document identifier, and workspace storage APIs. Polyglot uses the native document ID to associate each stored source with its notebook document. Verified source revisions and their draft checkpoints live under `data/storage/petal/siyuan-polyglot` in the SiYuan workspace. The package currently supports TOML through an internal format handler. [Recovery procedure](plugin/README.md#backup-recovery-and-removal)

## Known Consumers

SiYuan on Windows is the host consumer. v0.1.0 has operator-confirmed native desktop acceptance and independently verified use through the browser frontend and Windows kernel on the same host version. [Verification record](docs/v0.1.0-Build-Record.md)

## Companion Crates

The npm build and verification commands are maintainer tooling for the LDS package.

## Known Gaps

Cross-device sync, concurrent editing across separate SiYuan profiles, and compatibility beyond the tested SiYuan version remain unverified. v0.1.0 is delivered as a local SiYuan ZIP.
