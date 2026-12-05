# SiYuan Polyglot

A format-aware document plugin for SiYuan, starting with TOML. Import structured source directly, retain notebook context, and edit it as source rather than manually wrapping it in Markdown.

**Status:** PPS draft with a bounded Phase 0 prototype. **Target:** v0.1.0. See [Phase 0 verification](Phase-0-Verification.md) for observed host behavior and the outstanding gate.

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
| [SiYuan-Polyglot.manifest.toml](SiYuan-Polyglot.manifest.toml) | Entity identity and state |
| [Project-README.md](Project-README.md) | WGS project orientation |
| [AGENTS.md](AGENTS.md) | Agent read-first and guardrails |

## First safe action
Continue Phase 0 in a disposable Windows profile or VM. The [prototype](../phase0/README.md) covers a single fixture. Broad implementation starts after the feasibility review and delivery governance are resolved.

## References for implementation discovery
- https://github.com/siyuan-note/plugin-sample
- https://github.com/siyuan-note/siyuan/blob/master/docs/API.md
- https://codemirror.net/docs/
- https://github.com/codemirror/legacy-modes

These are candidate technical references, not evidence that this plugin has been tested. License and release channel are unassigned.
