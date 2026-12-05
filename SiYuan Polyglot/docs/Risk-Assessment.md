# Risk Assessment

Qualitative initial assessment, not measured probability. Owner for all open controls: project maintainer / assigned implementation agent; no individual assignment implied.

| ID | Risk | Impact | Control / decision |
|---|---|---|---|
| R1 | Host API cannot route normal tree clicks to a custom tab. | Medium | Prototype supported custom tabs and document actions. Accept explicit open action if necessary. |
| R2 | Raw storage and native anchor diverge after move, rename, deletion or restore. | High | Key by durable ID, not title/path; test lifecycle and recovery; document ownership. Do not use unsafe raw storage if lifecycle cannot be controlled. |
| R3 | Save failure, concurrent tabs or encoding changes corrupt source. | High | One authority, conflict detection or single editing instance, safe commit/recovery, explicit encoding policy, byte-level fixtures. |
| R4 | Host backup or sync does not include plugin-managed source. | High | Inspect actual storage coverage, test backup/restore, provide explicit export/recovery; disclose sync limits. Never claim host sync without evidence. |
| R5 | Plugin disable/update/uninstall hides or removes source. | High | Test disable and re-enable, document export and removal consequences before deletion; use a recovery-capable storage choice. |
| R6 | Source is absent from native content indexing. | Medium | Require title/placement discovery; disclose indexing limitation. Derived indexing only in future unless safe and necessary. |
| R7 | Host updates break plugin integration. | Medium | Record tested host version; prefer supported APIs; minimal coupling; regression smoke tests. |
| R8 | Imported filenames, paths or source cause unsafe traversal or DOM injection. | High | Validate destination paths, restrict writes to managed storage, render source as text, reject unsafe paths; no execution of imported content. |
| R9 | Batch import produces duplicates or partial entries. | Medium | Detect collisions, isolate per-file failures, report results, avoid orphaned committed records. |
| R10 | Extensibility becomes premature framework construction. | Medium | TOML only; small internal handler interface; reject unrelated additions. |
| R11 | Theme or dependency churn adds maintenance overhead. | Medium | Bundle pinned editor dependencies, use host theme variables or minimal adapter; optional reuse of pipeline themes. |
| R12 | Governing delivery class was unclear for host plugins. | Resolved | The operator approved the host-loadable package classification under LDS on 2026-12-05. The [library interface note](../Library-Interface-Note.md) records the host contract and packaging scope. |

## Gate decision
R1–R5 and R12 are the initial decision focus. R1 can be accepted with explicit open action. R2–R5 require safe storage and recovery evidence before broad implementation. All risks remain open until tested or explicitly accepted; no risk reduction is asserted by this document alone.
