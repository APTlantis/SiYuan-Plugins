# SiYuan Artifact Import

Private Windows desktop plugin, identity **artifact-import**, version **0.1.2**. Import original documents and media with visual previews, searchable companion documents, and a dedicated artifact catalog. Experimental; consult [VERIFICATION.md](VERIFICATION.md) for evidence and remaining acceptance checks.

## Install and configure

1. Build or obtain `dist/package.zip`. Extract its contents into your SiYuan workspace's `data/plugins/artifact-import` directory. The directory name must match `plugin.json.name`.
2. Use **Configure Artifact Import → Set up PDF / Office worker** to create the plugin-local Python environment and download pinned core dependencies, or run the included `setup.ps1`. This explicit action does not install speech recognition or download models. See [SETUP.md](SETUP.md) for tools and offline preparation.
3. Enable the plugin in SiYuan and run **Configure Artifact Import**. Choose an open notebook; optionally supply a parent document ID. Use **Check dependencies** before the first import.
4. Run **Import Artifacts** or click the upload top-bar icon. Select/drop files or scan a folder path. Review file sizes, duplicates, warnings, OCR/transcription options, and original-only choices before importing.

Commands: **Import Artifacts**, **Artifact Import Queue**, **Configure Artifact Import**.

## What you get

One artifact overview links to the untouched original and keeps your annotations separate. Child documents contain numbered pages/slides, chapter content, sheet previews, playback, or transcripts. An extraction contents document records metadata, warnings, and links. One bound **Artifacts Catalog** row holds source identity and extraction status. Tags and Notes are yours to edit.

PDFs and presentations show their first page/slide in new overviews. Presentation slide images are the first companion documents, followed by slide text and notes. Missing PDFium/Pillow/LibreOffice or a failed slide renderer stops the import before publication; presentations are never silently imported as text only. **Original only** remains an explicit attachment-only choice. Retrying an older text-only job regenerates its missing previews without replacing your overview annotations.

Exact duplicates open the existing overview. Changed source bytes create another hash-addressed artifact. PDFs/slides group by 20; books follow spine/chapter order; sheets get individual documents; timed transcripts group by ten minutes. Spreadsheet previews show at most 100 rows and 20 columns and link to full CSV extracts.

## Queue and recovery

One worker runs at a time. The queue shows stages and elapsed time. **Pause / cancel current** stops conversion or stops publication at its next checkpoint. It retains completed work. Interrupted jobs become retryable after restart; they are not silently resumed.

**Retry missing stages** reuses uploaded assets and completed generated documents. Partial conversions rerun conversion so a newly configured dependency can fill a gap. **New extraction revision** preserves existing generated documents and adds a fresh revision. **Generate transcript** explicitly starts local transcription after import.

The overview is user-owned after creation. Generated content is compared with its stored read-back hash before reuse; an edit blocks ordinary retry and directs you to a new revision. Tags/Notes are never replaced. Queue and publication checkpoints use SiYuan plugin storage; staging is private `.staging/` inside the installed plugin folder. Keep staging and plugin data until interrupted imports are resolved. Successful staged files can be removed manually after backup; subsequent extraction regenerates them from the source.

## Capability and fidelity

See [CAPABILITIES.md](CAPABILITIES.md). Static slide rendering depends on LibreOffice/fonts and does not preserve animation. PDF text reading order and OCR can need correction. EPUB encrypted-resource declarations are rejected. Spreadsheets preserve source workbooks without executing formulas/macros; CSV formula strings should be treated as data when opened externally. Media originals remain available when transcoding or text extraction fails.

External images and active HTML are omitted from searchable projections. Linked Office resources are sanitized for previews; sources remain unchanged. Protected/corrupt inputs stop with an actionable error; choose **Original only** explicitly when appropriate. Import never downloads a model or sends your documents to cloud conversion.

## Development

Node 24, npm with `package-lock.json` or pnpm, Python 3.13. On a fresh checkout:

```powershell
npm ci
.\scripts\setup.ps1
npm run check
npm test
.\.venv\Scripts\python.exe -m unittest discover -s worker\tests -v
npm run build
```

`dist/package.zip` contains the frontend, worker, pinned requirements, setup script and operator guides; it excludes models, virtual environments, test media, and local LibreOffice files. [Project-README.md](Project-README.md) maps the implementation and recovery records. No marketplace publication or production installation is performed by the build.
## Notebook lookup recovery (0.1.2)

If an import reports **Query notebook failed**, open or restore its original destination notebook in the original workspace, then use **Retry missing stages**. Each queued job retains its saved destination; selecting another notebook in Configuration only affects new jobs. Do not delete queue checkpoints or re-add earlier imports to work around this error, since that can duplicate documents. Version 0.1.2 checks missing/closed notebooks before conversion and publication and names the unavailable notebook in its error. Redirecting partially published jobs requires a separate recovery review.

