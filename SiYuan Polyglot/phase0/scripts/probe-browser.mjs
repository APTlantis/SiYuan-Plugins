import assert from 'node:assert/strict';
import { readFile, realpath, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { unzipSync } from 'fflate';
import { chromium } from 'playwright-core';
import { post } from '../src/api.ts';

const pluginName = 'siyuan-polyglot-phase0';
const anchorTitle = 'polyglot-phase0.toml';

export async function installProbePackage(frontend) {
  const zip = await readFile(new URL('../dist/package.zip', import.meta.url));
  const archive = unzipSync(zip);
  const expected = ['README.md', 'index.css', 'index.js', 'plugin.json'];
  assert.deepEqual(Object.keys(archive).sort(), expected);
  const form = new FormData();
  form.append('file', new Blob([zip], { type: 'application/zip' }), 'package.zip');
  form.append('frontend', frontend);
  const response = await fetch('/api/bazaar/installLocalBazaarPackage', { method: 'POST', body: form });
  assert.equal(response.status, 200);
  const installed = await response.json();
  assert.equal(installed.code, 0, installed.msg);
  assert.equal(installed.data.packageName, pluginName);
  await post('/api/setting/setBazaar', { trust: true, petalDisabled: false });
  await post('/api/petal/setPetalEnabled', { packageName: pluginName, enabled: true, app: 'polyglot-probe' });
}

export async function runBrowserProbe({ browserArgument, origin, authCode, run, anchorId, source,
  fixture, edited, receipt, restart }) {
  if (!isAbsolute(browserArgument)) throw new Error('Supply the full path to Chrome.');
  const executablePath = await realpath(browserArgument);
  if (!/\\chrome\.exe$/i.test(executablePath)) throw new Error('Use the installed Chrome executable.');
  await installProbePackage('browser-desktop');
  const browser = await chromium.launchPersistentContext(join(run, 'chrome-profile'), {
    executablePath, headless: true, chromiumSandbox: true, args: ['--no-first-run', '--disable-background-networking'],
  });
  const page = browser.pages()[0];
  const failures = [];
  const requests = [];
  page.on('pageerror', error => failures.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') failures.push(message.text());
  });
  page.on('response', async response => {
    const route = new URL(response.url()).pathname;
    if (route === '/api/petal/loadPetals') {
      const answer = await response.json().catch(() => ({}));
      requests.push({ route, status: response.status(), code: answer.code,
        plugins: answer.data?.map(plugin => ({ name: plugin.name, enabled: plugin.enabled, jsLength: plugin.js?.length })) });
    } else if (response.request().postData()?.includes('experiment.json')) {
      requests.push({ route, status: response.status(), type: response.headers()['content-type'] });
    }
  });
  const editor = page.getByRole('textbox', { name: 'TOML source' });
  const control = label => page.locator('.polyglot-phase0').getByRole('button', { name: label, exact: true });
  const importButton = page.locator('[data-id="import-toml-fixture"]');

  async function load() {
    const login = await browser.request.post(`${origin}/api/system/loginAuth`, { headers: { Origin: origin }, data: { authCode } });
    assert.equal((await login.json()).code, 0);
    await page.goto(`${origin}/stage/build/desktop/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#barPlugins').waitFor();
    if (!await importButton.isVisible()) {
      await page.locator('#barPlugins').click();
      const menuImport = page.getByText('Import Phase 0 TOML fixture', { exact: true });
      if (await menuImport.isVisible()) return;
      await page.keyboard.press('Escape');
    }
    await importButton.waitFor({ timeout: 12000 });
  }

  async function openFromTree() {
    const row = page.locator(`.sy__file [data-node-id="${anchorId}"]`).first();
    if (!await row.isVisible()) {
      await page.locator('.sy__file').getByText('Polyglot Phase 0', { exact: true }).click();
    }
    await row.click({ button: 'right', timeout: 6000 });
    await page.getByText('Plugin', { exact: true }).filter({ visible: true }).last().hover();
    await page.getByText('Open TOML source', { exact: true }).click();
    await page.locator('.polyglot-phase0').waitFor({ timeout: 6000 });
  }

  async function exportBytes() {
    const [download] = await Promise.all([page.waitForEvent('download'), control('Export TOML').click()]);
    assert.equal(download.suggestedFilename(), anchorTitle);
    return new Uint8Array(await readFile(await download.path()));
  }

  async function importFixture() {
    const picker = page.waitForEvent('filechooser');
    if (await importButton.isVisible()) await importButton.click();
    else await page.getByText('Import Phase 0 TOML fixture', { exact: true }).click();
    await (await picker).setFiles(join(run, 'fixture.toml'));
    await editor.waitFor({ timeout: 8000 });
  }

  async function replaceName(name) {
    await editor.locator('.cm-line').filter({ hasText: 'name =' }).click();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+End');
    await page.keyboard.insertText(`name = "${name} 東京"`);
  }

  try {
    await page.emulateMedia({ colorScheme: 'light' });
    await load();
    await importFixture();
    assert.match(await editor.innerText(), /Zürich/);
    assert.ok(await page.locator('.polyglot-phase0 .cm-lineNumbers').isVisible());
    assert.ok(await editor.locator('.cm-line span').count() > 0);
    assert.deepEqual(await exportBytes(), fixture);
    const light = await page.locator('.polyglot-phase0').evaluate(element => getComputedStyle(element).backgroundColor);
    await page.locator('.polyglot-phase0').screenshot({ path: join(run, 'editor-light.png') });
    receipt.checks.push('Built plugin imported and opened the fixture with TOML highlighting and byte-exact export');
    const originalToken = (await source.read()).token;
    await control('Close').click();
    await editor.waitFor({ state: 'hidden' });
    await importFixture();
    assert.equal((await source.read()).token, originalToken);
    receipt.checks.push('Reimporting the same untouched fixture reused the existing anchor and revision');

    await replaceName('Québec');
    await page.keyboard.press('Control+z');
    assert.match(await editor.innerText(), /Zürich/);
    await page.keyboard.press('Control+y');
    assert.match(await editor.innerText(), /Québec/);
    await page.keyboard.press('Control+f');
    await page.locator('.polyglot-phase0 .cm-search input').first().waitFor();
    await page.keyboard.press('Escape');
    await control('Save').click();
    await page.getByText('Saved and verified.').waitFor();
    assert.deepEqual(await exportBytes(), edited);
    await control('Close').click();
    await editor.waitFor({ state: 'hidden' });
    await page.emulateMedia({ colorScheme: 'dark' });
    await post('/api/system/setAppearanceMode', { mode: 1 });
    await restart();
    await load();
    if (await editor.isVisible()) {
      await control('Close').click();
      await editor.waitFor({ state: 'hidden' });
    }
    await openFromTree();
    await editor.waitFor();
    assert.deepEqual(await exportBytes(), edited);
    await page.locator('html[data-theme-mode="dark"]').waitFor({ state: 'attached', timeout: 6000 });
    const dark = await page.locator('.polyglot-phase0').evaluate(element => getComputedStyle(element).backgroundColor);
    assert.notEqual(dark, light);
    await page.locator('.polyglot-phase0').screenshot({ path: join(run, 'editor-dark.png') });
    receipt.checks.push('The editor followed SiYuan from its default light theme to its default dark theme');
    receipt.checks.push('Editor undo, redo, search, save and tree re-open worked, including after a kernel restart');

    await replaceName('Unsaved');
    await page.getByText('Draft checkpointed. Save to commit it.').waitFor();
    await control('Close').click();
    const dialog = page.locator('.polyglot-phase0 dialog');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.match(await editor.innerText(), /Unsaved/);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await importButton.waitFor();
    if (!await page.getByText('A checkpointed draft is available.').isVisible()) {
      await openFromTree();
    }
    await control('Restore draft').click();
    assert.match(await editor.innerText(), /Unsaved/);
    assert.deepEqual((await source.read()).bytes, edited);
    await control('Close').click();
    await dialog.getByRole('button', { name: 'Discard' }).click();
    await editor.waitFor({ state: 'hidden' });
    assert.deepEqual((await source.read()).bytes, edited);
    receipt.checks.push('Close cancellation retained edits, a checkpoint restored after reload, and discard preserved the committed revision');

    const setEnabled = enabled => post('/api/petal/setPetalEnabled', { packageName: pluginName, enabled, app: 'polyglot-probe' });
    await setEnabled(false);
    await importButton.waitFor({ state: 'detached', timeout: 7000 });
    assert.deepEqual((await source.read()).bytes, edited);
    await setEnabled(true);
    await importButton.waitFor({ timeout: 7000 });
    await openFromTree();
    await editor.waitFor();
    const preUninstallExport = await exportBytes();
    assert.deepEqual(preUninstallExport, edited);
    await writeFile(join(run, 'pre-uninstall.toml'), preUninstallExport);
    await control('Close').click();
    await editor.waitFor({ state: 'hidden' });
    receipt.checks.push('Disable and re-enable preserved the committed source and allowed re-open and export');

    await post('/api/bazaar/uninstallBazaarPlugin', { packageName: pluginName });
    await importButton.waitFor({ state: 'detached', timeout: 7000 });
    const storedAfterUninstall = await source.read().catch(() => null);
    receipt.storageRetainedAfterUninstall = storedAfterUninstall !== null;
    if (storedAfterUninstall) assert.deepEqual(storedAfterUninstall.bytes, edited);
    assert.deepEqual(new Uint8Array(await readFile(join(run, 'pre-uninstall.toml'))), edited);
    receipt.checks.push('Native uninstall removed the plugin UI and the pre-uninstall export remained usable');
  } catch (error) {
    await page.screenshot({ path: join(run, 'browser-failure.png') }).catch(() => {});
    throw error;
  } finally {
    await writeFile(join(run, 'browser-errors.json'), JSON.stringify(failures, null, 2));
    await writeFile(join(run, 'browser-requests.json'), JSON.stringify(requests, null, 2));
    await browser.close();
  }
}
