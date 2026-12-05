# Authorized private installation — 2026-10-13

User approved updating the existing plugin in `D:\.library\SiYuan` and setting up its local PDF/Office worker. Installed version 0.1.1 at `D:\.library\SiYuan\data\plugins\artifact-import`. Every installed package file matches the reviewed ZIP; the original ZIP SHA-256 is `0c0f92005f44a98a49c8aea3fa7089202fd181a0c973711f9fda284a3a5e374a`.

Backup: `.test-artifacts/install/20261013T193933Z/package` contains the replaced package files; `storage` contains recovery copies of settings and queue. Installed settings/queue hashes were unchanged by the upgrade. No staging files, imported documents, annotations or catalog data were overwritten or deleted. Receipt: `reports/install-2026-10-13.json`.

The installed setup script created `.venv` inside that plugin directory and installed pinned core requirements. No transcription runtime or speech model was installed. The stored Python setting is blank, which correctly selects this installed plugin-local environment.

The real TypeScript worker bridge then loaded the installed Python and installed worker, rendered two user-selected PDFs and three presentations into project-owned test staging, and verified 27 numbered images and unchanged source hashes. Receipt: `reports/installed-visual.json`. This is installed conversion-worker evidence, not desktop editor acceptance or production document creation.

The running SiYuan kernel was identified as `T:\Workspace`; it was left alone. Open `D:\.library\SiYuan` in SiYuan to load this upgrade, enable Artifact Import if needed, and perform the remaining actual plugin UI acceptance. No package was installed in `T:\Workspace`.

Rollback: disable Artifact Import in the D workspace, copy the backed-up package files over matching installed paths, and reload it. Preserve `.venv`, `.staging` and plugin storage. Storage recovery copies are precautionary; the upgrade did not change those files, so do not restore old queue data over subsequent imports.

The ZIP's VERIFICATION document reflects its pre-installation build gate. This dated supplement records the later authorized installation and its proof limits. Native desktop import/retry/editor verification remains outstanding until this workspace is opened.
