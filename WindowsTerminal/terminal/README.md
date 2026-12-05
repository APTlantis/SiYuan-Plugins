# Windows Terminal for SiYuan

![status](https://img.shields.io/badge/status-not-recorded-blue)
![license](https://img.shields.io/badge/license-MIT-lightgrey)
![stage](https://img.shields.io/badge/stage-not-recorded-orange)
![language](https://img.shields.io/badge/language-TypeScript-and-JavaScript-lightgrey)

A Windows-only SiYuan plugin that embeds independent PowerShell and Command Prompt sessions in a resize-aware dock. Each tab runs in a native Windows ConPTY and retains its own terminal state and scrollback. Requirements: Windows 10 version 1809 or newer, Go 1.24+, and Node.js 20+.

This documentation update did not run product verification. Consult the dated project, test, and release records below for evidence and its limits.

Quick links: [Technical guide](#current-technical-guide-retained-without-content-edits)
---

## What This Project Covers

| Area | Summary |
|------|---------|
| Features | See the retained technical guide for the documented details. |
| Build | Requirements: Windows 10 version 1809 or newer, Go 1.24+, and Node.js 20+. npm install |
| Architecture and security | The TypeScript frontend launches the bundled Go executable on an OS-assigned loopback port. A cryptographically random 256-bit token authenticates the WebSocket handshake. The backend accepts only loopback browser ori... |
| Protocol | Client messages: `create`, `data`, `resize`, and `close`. Server messages: `created`, `data`, `exit`, `closed`, and `error`. Creation uses a `request_id`; all session traffic uses the backend-issued `session_id`. PTY ... |
| Status | This is an internal, local plugin and is not prepared for SiYuan Marketplace distribution. |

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
    A["Project inputs"] --> B["Windows Terminal for SiYuan"]
    B --> C["Project outputs and state"]
    B --> D["Logs, manifests, or evidence where implemented"]
```
This overview is intentionally limited; consult the implementation and documentation for the actual data flow.

---

## Repository Layout

```text
.gocache/
backend/
scripts/
src/
.gitignore
index.css
index.js
LICENSE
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
| License | MIT |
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

MIT. See [LICENSE](LICENSE) for the license text.

---

## Author

Maintainer information is recorded in the project manifest where available.

<details>
<summary>Current technical guide (retained without content edits)</summary>

# Windows Terminal for SiYuan

A Windows-only SiYuan plugin that embeds independent PowerShell and Command Prompt sessions in a resize-aware dock. Each tab runs in a native Windows ConPTY and retains its own terminal state and scrollback.

## Features

- Multiple isolated PowerShell and Command Prompt tabs
- Native ConPTY resizing through xterm.js's fit measurements
- Automatic `pwsh.exe` detection with Windows PowerShell fallback
- Loopback-only, per-launch authenticated WebSocket transport
- Session cleanup on tab close, plugin unload, connection loss, and SiYuan exit
- Eight-session limit and bounded protocol messages

## Build

Requirements: Windows 10 version 1809 or newer, Go 1.24+, and Node.js 20+.

```powershell
npm install
npm run check
npm run build
```

The release artifact is `package.zip`. For local development, place the project at `{workspace}\data\plugins\windows-terminal`, build it, and enable **Windows Terminal** under SiYuan's downloaded plugins.

## Architecture and security

The TypeScript frontend launches the bundled Go executable on an OS-assigned loopback port. A cryptographically random 256-bit token authenticates the WebSocket handshake. The backend accepts only loopback browser origins and maps the fixed `powershell` and `cmd` identifiers to known executables; the protocol cannot launch arbitrary commands.

The terminal backend does not read or write SiYuan data. Its default working directory is the current SiYuan workspace, so commands typed by the operator still have the same filesystem authority as any terminal opened there.

## Protocol

Client messages: `create`, `data`, `resize`, and `close`. Server messages: `created`, `data`, `exit`, `closed`, and `error`. Creation uses a `request_id`; all session traffic uses the backend-issued `session_id`. PTY output is base64 encoded so WebSocket chunk boundaries cannot corrupt split UTF-8 sequences.

## Status

This is an internal, local plugin and is not prepared for SiYuan Marketplace distribution.


</details>