# Local runtime setup

Requirements: Windows SiYuan desktop (minimum manifest version 3.8.4; API acceptance tested on 3.8.6), Node/npm for source builds, and Python 3.13 for the tested worker setup.

## Python worker

In SiYuan, use **Configure Artifact Import → Set up PDF / Office worker**. This button downloads only the pinned core libraries, saves the resulting plugin-local Python executable, and checks readiness. LibreOffice is a separate installed dependency. Existing quoted paths copied from Explorer are accepted and normalized. If you select a different system Python, its installed libraries must also satisfy the core requirements; Pandoc and Tesseract alone do not provide PDF rendering.

From the extracted installed plugin directory:

```powershell
.\setup.ps1
```

From the development checkout use `scripts/setup.ps1`. The script creates `.venv` beside `worker` and installs pinned core requirements. Set **Python executable** to that environment's `Scripts/python.exe`, or leave blank to use it automatically. A source-checkout environment may also be selected explicitly; never point at the Codex runtime.

Setup uses network package downloads. For offline setup, prepare wheels on a connected machine with the same Windows/Python architecture, then run pip with `--no-index --find-links <wheel-folder>` against the included requirements.

## External executables

- Pandoc: detected through PATH or `C:\Program Files\Pandoc\pandoc.exe`; tested version 3.11. Required for DOCX/ODT/RTF/EPUB/HTML content conversion. PPTX slide text and XLSX previews use dedicated readers.
- LibreOffice: detected at `C:\Program Files\LibreOffice\program\soffice.exe` or through an explicit **soffice executable**. Prefer `soffice.com` on Windows for console status. Rendering uses an isolated profile per staged artifact. Local testing used a signed, project-extracted 26.2.6.3 package; its bytes are not included in the plugin ZIP. [Official download](https://www.libreoffice.org/download/).
- Tesseract: detected at `C:\Program Files\Tesseract-OCR\tesseract.exe`; English `eng` default. The dependency check lists installed language packs. Use `eng+spa` or another installed combination when needed.
- FFmpeg and FFprobe: detected through PATH or explicit paths. Both are needed for metadata, thumbnails, embedded captions and compatible playback derivatives.

Run **Check dependencies** to see exact executable paths, Python modules, OCR languages, and local model readiness. Missing functionality is shown in file review and conversion warnings; original-only import is always an explicit choice.

## Optional local speech recognition

```powershell
.\setup.ps1 -Transcription -DownloadModelTo 'D:\Models\whisper-small'
```

This is an explicit download action. It installs the pinned speech runtime and downloads multilingual `small`. Set **Local speech model folder** to that directory. The directory must include `model.bin`. Imports use `local_files_only=True`, CPU/int8 and local language detection; they never fetch missing model files. A different compatible local CTranslate2 Whisper model directory can be selected. Transcription is off by default.

## Rollback and recovery

Disable the plugin to stop new jobs. Back up the plugin storage, catalog and imported documents before uninstalling. Disabling/uninstalling does not remove originals already uploaded to SiYuan or delete artifact documents. Do not delete staging while a job is incomplete. A failed job's overview and uploaded assets may already exist; use Retry rather than deleting arbitrary vault files.

The native acceptance script creates its own workspace and restores SiYuan's Windows workspace registry. Run it only when no ordinary SiYuan kernel is running. Never point `ARTIFACT_TEST_KERNEL` at an unrelated executable. A forced interruption may bypass its cleanup; do not use its workspace as your everyday notebook.
