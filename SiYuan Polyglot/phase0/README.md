# SiYuan Polyglot Phase 0

This private prototype tests one TOML fixture against a disposable SiYuan workspace. The build targets the Windows host. It provides one import action, one notebook anchor, and a CodeMirror source tab with Save, Export TOML, and Close controls.

## Build and verify

Run these commands in this directory with Node.js 24 and npm.

```powershell
npm ci --ignore-scripts
npm run check
npm test
npm run build
```

The build writes `dist/package.zip`. For the native kernel experiment, run `npm run probe:kernel -- <kernel-executable>` and pass the full path to `SiYuan-Kernel.exe`. The probe requires SiYuan's `--home-dir` option and checks that the kernel registers only the generated workspace. The profile, workspace and fixture live under `.runs`. Use a separate Windows account or VM for the Electron desktop experiment.

Pass the full path to `chrome.exe` as the second argument to exercise the browser frontend. That check installs the just-built ZIP in the disposable workspace and enables SiYuan's plugin trust setting there. The Chrome user data directory is also under `.runs`.

In the separate Windows account or VM, pass `--prepare-desktop` as the second argument to install the ZIP into a new test workspace without opening Chrome. The receipt gives the workspace and fixture paths. Open that workspace from the isolated account's SiYuan desktop app and run the same import, edit, export, restart, and recovery checks.

Use only generated fixtures with this build. The plugin requires its Phase 0 workspace marker. The marker names the experiment notebook and the preallocated document ID. Use the import button, then right-click the anchor and select **Open TOML source** to reopen it. An interrupted first import leaves a staged source. Retry with the same fixture so the stable document ID can be reconciled.

## Source recovery

The experiment keeps source files under `data/storage/petal/siyuan-polyglot-phase0/<document-id>` in the test workspace. Each committed revision consists of a `.toml` file and a `.commit.json` marker with a revision number and SHA-256. Earlier revisions remain available. The corresponding `.draft.toml` is a checkpoint of uncommitted edits.

Before removal, close SiYuan and back up the experiment storage directory together with the notebook. To recover without the plugin, choose the latest contiguous revision whose marker points to the preceding revision and whose SHA-256 matches the `.toml` file. Use `Get-FileHash -Algorithm SHA256 -LiteralPath <file>` to verify the hash. Copy the verified `.toml` to a destination of your choice. Inspect any draft separately before using it.
