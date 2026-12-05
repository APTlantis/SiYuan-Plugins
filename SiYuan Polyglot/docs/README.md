# SiYuan Polyglot

A format-aware document plugin for SiYuan, starting with TOML. Import structured source directly, retain notebook context, and edit it as source rather than manually wrapping it in Markdown.

**Status:** PPS draft with a local v0.1.0 build. See the [v0.1.0 build record](v0.1.0-Build-Record.md) for verification and the [plugin guide](../plugin/README.md) for installation and recovery.

```mermaid
flowchart TD
    A[Import file] --> B{Format dispatch}
    B -->|Markdown| C[Native SiYuan workflow]
    B -->|TOML| D[Native document identity]
    D --> E[Dedicated source editor]
    E <--> F[Authoritative source storage]
    F --> G[TOML export]
    B -. future .-> H[JSON handler]
```

## Documentation map

| Document | Purpose |
|---|---|
| [Project-Proposal.md](Project-Proposal.md) | Mission, decisions, governance and constraints |
| [Scope-Boundary.md](Scope-Boundary.md) | Current-version fence |
| [Risk-Assessment.md](Risk-Assessment.md) | Risks and controls |
| [Success-Criteria.md](Success-Criteria.md) | Completion contract and evidence |
| [Roadmap.md](Roadmap.md) | Sequencing and feasibility gate |
| [Phase-0-Verification.md](Phase-0-Verification.md) | Prototype results and outstanding acceptance checks |
| [v0.1.0-Build-Record.md](v0.1.0-Build-Record.md) | Local package, release notes, and acceptance evidence |
| [SiYuan Polyglot.manifest.toml](../SiYuan%20Polyglot.manifest.toml) | Entity identity and state |
| [Project-README.md](../Project-README.md) | WGS project orientation |
| [PROJECT-READMAP.toml](../PROJECT-READMAP.toml) | Project discovery and supporting evidence |
| [Library-Interface-Note.md](../Library-Interface-Note.md) | LDS host interface and compatibility |
| [AGENTS.md](../AGENTS.md) | Agent read-first and guardrails |

## Installation and acceptance

The operator authorized the local build after reviewing [Phase 0](Phase-0-Verification.md) and confirmed [native desktop acceptance](v0.1.0-Build-Record.md#native-desktop-acceptance) in the Library workspace. The project is registered in the SiYuan Plugins group under LDS for local delivery. Use the [plugin guide](../plugin/README.md) for installation and recovery.

## References for implementation discovery
- https://github.com/siyuan-note/plugin-sample
- https://github.com/siyuan-note/siyuan/blob/master/docs/API.md
- https://codemirror.net/docs/
- https://github.com/codemirror/legacy-modes

The local build record documents the plugin tests. The project license and public distribution channel remain unassigned.
