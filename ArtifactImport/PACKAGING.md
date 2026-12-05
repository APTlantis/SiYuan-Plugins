# Private packaging

From this checkout, run `npm ci`, `npm run check`, `npm run build`, `npm test`, and `.venv/Scripts/python.exe -m unittest discover -s worker/tests -v`. The project instruction names equivalent pnpm script commands; the current Corepack pnpm shim tries a blocked registry lookup, so npm executes the same pinned script tools.

Run `.venv/Scripts/python.exe scripts/verify-package.py` after the final build. It checks the actual ZIP, package/plugin version equality, worker bytes, root manifest and localization layout, and the exclusion of environments, models, tools, test data and original media. It writes `dist/SHA256SUMS.txt` and `reports/package-check.json`.

Deliver `dist/package.zip`, its adjacent hashes, SETUP/CAPABILITIES and the dated verification record. ZIP contents are rooted directly at `plugin.json`, not at a parent project directory. Extract into the exact installed directory `data/plugins/artifact-import`. The ZIP contains the Python worker and pinned requirements, not a Python runtime, LibreOffice installation or speech model. Core setup is explicit and local to the plugin.

Replacing installed files is an explicit separate action. Preserve `.staging`, `.venv`, plugin storage and imported documents during upgrades. Back up existing package files first. Reload the plugin after replacement; a queued job retains completed publication checkpoints.
