# SiYuan Polyglot 0.1.0

SiYuan Polyglot imports TOML sources into SiYuan notebooks and gives each source a dedicated editor tab. The first supported host target is SiYuan 3.8.12 on Windows.

## Install and use

Install `package.zip` from the local package option in SiYuan's Marketplace, then enable **SiYuan Polyglot**. SiYuan may ask you to confirm that you trust the plugin before loading it.

- Use **Polyglot import** in the toolbar to import a TOML file or a directory into the root of an open, unencrypted notebook.
- To import below an existing document, right-click it in the document tree and use **Plugin → Import TOML file here** or **Import TOML directory here**.
- Directory import retains the selected directory name and nested paths. An existing unique matching document can serve as a parent. The results list reports collisions and skipped or failed files. Import leaves the selected files untouched. After an interrupted import, pick the same files and destination to resume the recorded attempt.
- Open a source from **Plugin → Open TOML source** on its document. Press **Ctrl+S** to commit changes or use **Export TOML** to choose which version to export. The editor checkpoints unsaved changes for recovery. Earlier-revision drafts can be exported separately.

TOML supports strict UTF-8 with an optional BOM, plus LF and CRLF line endings. Existing line endings survive editing and export. New line endings use the first separator in the opened file or LF when the file has none. The editor accepts unfinished TOML text so you can save work in progress.

## Backup, recovery, and removal

The notebook tree stores each document's title and placement. The unencrypted source bytes are stored in `data/storage/petal/siyuan-polyglot/sources/<document-id>` inside the SiYuan workspace. A notebook-level encryption setting does not protect that separate storage. Keep Polyglot anchors in open, unencrypted notebooks.

Export any important source or draft before removing the plugin. A SiYuan **Data** export can also back up the notebook and the Polyglot storage together. SiYuan 3.8.12 restored both from a verified Data backup during testing. If the restored document is missing from the index, use SiYuan's built-in **Rebuild data index** command and verify its title and placement before editing.

To recover a file without Polyglot, locate its document ID in the notebook anchor text. In the matching source directory, find the latest valid `.commit.json` whose parent links form a contiguous chain. Match its `token` to the `.toml` basename and its `sha256` to the result of `Get-FileHash -Algorithm SHA256 -LiteralPath <file>`. Copy the verified `.toml` out of the workspace. A `.draft.toml` file is an uncommitted revision. A pending `import.toml.partial` is a staged copy. Keep the `anchors`, `imports`, and `sources` directories together when backing up the plugin data manually.

SiYuan searches native titles and placement. Use the source editor's search for TOML content. Cross-device synchronization and concurrent editing across distinct SiYuan profiles are outside the verified workflow. Use a single profile or export the source before switching profiles.

## Build

From the plugin source directory, use Node.js 24 and the committed npm lockfile.

```powershell
npm ci --ignore-scripts
npm run check
npm test
npm run build
```

The package is written to `dist/package.zip`.
