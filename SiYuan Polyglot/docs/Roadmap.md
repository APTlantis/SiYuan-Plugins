# Roadmap

## Phase 0 — Feasibility and PPS readiness
Prototype in a disposable SiYuan workspace using supported APIs. Create one native document identity, open a custom tab, load TOML with CodeMirror, edit/save, restart and reopen. Test rename/move, backup/restore coverage, disablement and export. Determine whether raw file plus anchor is safe; otherwise test a native code-block-backed source editor. Establish supported encoding and host version, dirty-close handling and recovery. Record actual API behavior, test evidence, storage decision and open-action fallback. Confirm delivery governance and workspace placement with City Hall. Promote PPS from draft to ready only after the gate is accepted; no broad work before that.

## Phase 1 — Data spine

On 2026-12-05 the operator authorized proceeding with the local v0.1.0 build while the formal gate remained open. See the [build record](v0.1.0-Build-Record.md) for implementation and acceptance status.
Establish stable association between notebook identity and authoritative source, safe persistence and recovery, and minimal format dispatch. Exit: single-document identity and source lifecycle tests pass.

## Phase 2 — Core workflows
Implement single and directory-tree import, TOML source editor, theme adaptation, save/reopen/export, and actionable import results. Exit: operator can complete the workflow without code fences; SC-01–04 demonstrated.

## Phase 3 — Verification
Run all acceptance tests including byte-level round trips, failure cases, host regression and recovery. Record limitations and distinguish completion findings from evolution findings. Exit: SC-01–08 satisfied, no unresolved completion blockers.

## Phase 4 — Release readiness
Produce reproducible host-compatible plugin package, install/remove and recovery instructions, release notes and applicable delivery evidence under the confirmed standard. Local usable delivery is sufficient; marketplace submission is deferred.

On 2026-12-05 the operator approved LDS for local package delivery and registration in the existing SiYuan Plugins group. The [build record](v0.1.0-Build-Record.md) captures the delivery evidence and remaining verification.

## Later evolution (not scheduled)
JSON is the next likely format. Add it only after TOML proves the handler boundary. Evaluate other formats, native search integration and advanced diagnostics independently; none are v0.1 obligations.
