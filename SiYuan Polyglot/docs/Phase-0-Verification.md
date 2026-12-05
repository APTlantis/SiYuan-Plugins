# SiYuan Polyglot Phase 0 verification

**Date** 2026-12-05  
**Host** SiYuan 3.8.12 on Windows 11 Pro  
**Decision** Keep PPS at `draft`. Continue Phase 0 with Electron desktop acceptance and City Hall review of the storage and delivery decisions.

## Prototype

The [Phase 0 package](../phase0/README.md) imports one synthetic UTF-8 TOML fixture into a generated notebook. The explicit **Plugin → Open TOML source** tree action opens the CodeMirror tab. Committed source stays in hash-verified `.toml` revisions keyed by the native document ID. Checkpointed drafts can be recovered independently of the committed revision.

The ZIP is built from locked npm dependencies. The tested ZIP has SHA-256 `bcb09fa0497b9c57489c0569a8cfd8520bac884f50306fba4c5ebf7309a5cc29`. The test runner successfully prepared a fresh workspace with that package and fixture for the Electron experiment in a disposable Windows account or VM.

## Verified behavior

- Type checking, packaging, and seven automated tests passed. The tests cover exact UTF-8, BOM and mixed newline handling, undo and redo, stale saves, a lost commit response, and earlier-revision recovery after a damaged write.
- The Windows kernel preserved the native document ID and source through rename, move, and restart. An injected interruption before publishing the commit marker preserved the prior source and draft. A subsequent save committed the edited bytes.
- A SiYuan Data export contained the relocated anchor and the managed source. Native Data import, followed by startup and index rebuild, recovered the same ID, path and source bytes after anchor deletion. A local repository snapshot listed the committed TOML and its commit marker.
- A Chrome smoke test installed the ZIP through SiYuan's local package API and exercised the SiYuan browser frontend against the Windows kernel. Reimporting the same untouched fixture reused its anchor and revision. The test completed byte-exact original and edited exports, undo and redo, search, tree reopen after restart, draft restore and discard, disable and re-enable, and native uninstall. The editor followed the host's default light and dark themes. Committed source remained in workspace storage after uninstall in this run. The exported file also remained usable.

The native fixture's SHA-256 was `7fa1807bb57c6603a6da2deedf209e779f546ff29a5845c7ccb8ddbd201c09d8` before editing and `697e6376c230336075c7ab43f1315314afc38d163d64b185007c47ebcd9fec60` after editing and recovery.

## Isolation and open checks

An initial sandboxed kernel launch attempted to write the regular SiYuan profile even though `USERPROFILE` was redirected. The sandbox denied those writes. The runner now requires the kernel's supported `--home-dir` flag and checks that the isolated profile registered only the generated workspace before proceeding. The browser run used a fresh Chrome profile.

At Phase 0 closeout, Electron acceptance, placement, and delivery classification were pending, and the raw store was the candidate for approval. The operator later confirmed native desktop acceptance and approved registration in the SiYuan Plugins group under LDS. Cross-device sync and compatibility beyond the tested host remain unverified. See the [v0.1.0 build record](v0.1.0-Build-Record.md).
