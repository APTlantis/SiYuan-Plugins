import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { chromium } from 'playwright-core';

const [kernelPath, browserPath] = process.argv.slice(2);
if (process.platform !== 'win32' || !kernelPath || !isAbsolute(kernelPath) || !browserPath
  || (browserPath !== '--prepare-desktop' && !isAbsolute(browserPath))) {
  throw new Error('Supply the absolute path to SiYuan-Kernel.exe and either the absolute path to Chrome or --prepare-desktop.');
}
const kernel = await realpath(kernelPath);
assert.match(kernel, /\\siyuan-kernel\.exe$/i);
const help = execFileSync(kernel, ['serve', '--help'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
assert.match(help, /--home-dir\s/, 'The kernel must support an isolated --home-dir.');

const output = fileURLToPath(new URL('../.runs/', import.meta.url));
await mkdir(output, { recursive: true });
assert.equal((await realpath(output)).toLowerCase(), resolve(output).toLowerCase());
const run = await mkdtemp(join(output, 'host-'));
const workspace = join(run, 'workspace');
const profile = join(run, 'profile');
const roaming = join(profile, 'AppData', 'Roaming');
const local = join(profile, 'AppData', 'Local');
const temp = join(profile, 'Temp');
const fixtureRoot = join(run, 'fixtures');
await Promise.all([workspace, roaming, local, temp, join(fixtureRoot, 'left'), join(fixtureRoot, 'right')].map(path => mkdir(path, { recursive: true })));

const left = Buffer.from('\ufeff# Polyglot fixture\r\n[main]\nname = "Zürich 東京"\r\nnotes = """\nfirst\r\n"""');
const changed = Buffer.from(left.toString().replace('Zürich', 'Québec'));
const right = Buffer.from('[main]\r\nname = "right"\r\n');
const single = Buffer.from('[main]\nname = "single"\n');
const singlePath = join(run, 'single.toml');
const samples = new Map([
  [join(fixtureRoot, 'left', 'config.toml'), left], [join(fixtureRoot, 'right', 'config.toml'), right],
  [join(fixtureRoot, 'notes.md'), Buffer.from('# Markdown stays on the native path\n')],
  [join(fixtureRoot, 'right', 'unsupported.toml'), Buffer.from([0xff, 0xfe, 0x00])], [singlePath, single],
]);
for (const [path, bytes] of samples) await writeFile(path, bytes);
const pkg = await readFile(new URL('../dist/package.zip', import.meta.url));
const receipt = { packageSha256: createHash('sha256').update(pkg).digest('hex'), checks: [] };

const port = await new Promise((accept, reject) => {
  const socket = createServer();
  socket.on('error', reject);
  socket.listen(0, '127.0.0.1', () => {
    const selected = socket.address().port;
    socket.close(error => error ? reject(error) : accept(selected));
  });
});
const origin = `http://127.0.0.1:${port}`;
const authCode = randomBytes(24).toString('hex');
let child;
let cookie = '';
let logs = '';
let browser;
let page;
const browserErrors = [];

async function request(endpoint, payload) {
  assert.ok(endpoint.startsWith('/api/'));
  const headers = new Headers({ Origin: origin });
  if (cookie) headers.set('Cookie', cookie);
  if (!(payload instanceof FormData)) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${origin}${endpoint}`, { method: 'POST', headers,
    body: payload instanceof FormData ? payload : JSON.stringify(payload), signal: AbortSignal.timeout(15000) });
  if (response.headers.has('Set-Cookie')) cookie = response.headers.get('Set-Cookie').split(';')[0];
  assert.equal(response.status, 200, endpoint);
  return response;
}

async function api(endpoint, payload = {}) {
  const result = await (await request(endpoint, payload)).json();
  if (result.code !== 0) throw new Error(`${endpoint}: ${result.msg}`);
  return result.data;
}

async function start() {
  cookie = '';
  let spawnError;
  let connectionError;
  child = spawn(kernel, ['serve', '--home-dir', profile, '--workspace', workspace, '--wd', dirname(dirname(kernel)),
    '--port', String(port), '--fixed-port=false', '--accessAuthCode', authCode, '--lang', 'en'], {
    cwd: run, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, USERPROFILE: profile, APPDATA: roaming, LOCALAPPDATA: local, TMP: temp, TEMP: temp },
  });
  child.on('error', error => { spawnError = error; });
  for (const channel of [child.stdout, child.stderr]) channel.on('data', bytes => { logs += bytes.toString(); });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (spawnError) throw spawnError;
    if (child.exitCode !== null) throw new Error(`Isolated kernel exited with status ${child.exitCode}.`);
    let booted = false;
    try {
      if (!cookie) await api('/api/system/loginAuth', { authCode });
      booted = cookie && (await api('/api/system/bootProgress')).progress >= 100;
    } catch (error) { connectionError = error.cause?.code ?? error.message; }
    if (booted) {
      const registered = JSON.parse(await readFile(join(profile, '.config', 'siyuan', 'workspace.json'), 'utf8'));
      assert.deepEqual(registered, [workspace]);
      assert.equal((await api('/api/system/getWorkspaceInfo')).workspaceDir, workspace);
      return;
    }
    await delay(200);
  }
  throw new Error(`Isolated kernel did not report readiness (${connectionError ?? 'boot pending'}).`);
}

async function stop() {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise(accept => child.once('exit', accept));
  child.kill();
  await exited;
}

async function restart() {
  await stop();
  await start();
}

async function retry(action, temporaryError) {
  for (let attempt = 0; ; attempt++) {
    try { return await action(); }
    catch (error) {
      if (attempt >= 40 || !temporaryError.test(error.message)) throw error;
      await delay(250);
    }
  }
}

const pluginName = 'siyuan-polyglot';
const displayName = 'Polyglot verification';
const selection = '20261205000004-test004';
const store = '/data/storage/petal/siyuan-polyglot';
const setEnabled = enabled => api('/api/petal/setPetalEnabled', { packageName: pluginName, enabled, app: 'polyglot-verification' });

async function install(frontend) {
  const form = new FormData();
  form.append('file', new Blob([pkg], { type: 'application/zip' }), 'package.zip');
  form.append('frontend', frontend);
  assert.equal((await api('/api/bazaar/installLocalBazaarPackage', form)).packageName, pluginName);
  await api('/api/setting/setBazaar', { trust: true, petalDisabled: false });
  await setEnabled(true);
}

function docPath(notebook, segments = []) {
  return api('/api/filetree/resolveDocPath', { notebook, start: { kind: 'root' }, segments });
}

async function findDocument(notebook, segments) {
  const data = await docPath(notebook, segments);
  assert.equal(data.status, 'resolved', segments.join('/'));
  return data.resolved;
}

function liveEditor() {
  return page.getByRole('textbox', { name: 'TOML source' }).filter({ visible: true });
}

function sourceButton(label) {
  return page.locator('.polyglot-source:visible').getByRole('button', { name: label, exact: true });
}

function toolbar() { return page.locator('[data-id="import-toml"]'); }

async function load() {
  const login = await browser.request.post(`${origin}/api/system/loginAuth`, { headers: { Origin: origin }, data: { authCode } });
  assert.equal((await login.json()).code, 0);
  await page.goto(`${origin}/stage/build/desktop/`, { waitUntil: 'domcontentloaded' });
  await page.locator('.sy__file').getByText(displayName, { exact: true }).waitFor({ timeout: 12000 });
}

async function openInTree(doc, label) {
  const ids = doc.segments.map(segment => segment.id);
  const tree = page.locator('.sy__file');
  const notebookRow = tree.getByText(displayName, { exact: true }).locator('xpath=ancestor-or-self::*[@role="treeitem"][1]');
  let parent = notebookRow;
  for (const id of ids) {
    const child = tree.locator(`[data-node-id="${id}"]`).first();
    await parent.waitFor({ state: 'attached' });
    if (!await child.count() && await parent.getAttribute('aria-expanded') !== 'true') {
      await parent.locator('.b3-list-item__arrow').first().dispatchEvent('click', { button: 0 });
    }
    await child.waitFor({ state: 'attached' });
    parent = child;
  }
  await parent.dispatchEvent('contextmenu', { button: 2, clientX: 180, clientY: 220 });
  await page.getByText('Plugin', { exact: true }).filter({ visible: true }).last().hover();
  await page.getByText(label, { exact: true }).filter({ visible: true }).last().click();
}

async function chooseFiles(kind, path) {
  await toolbar().click();
  const picker = page.waitForEvent('filechooser');
  await page.getByText(kind, { exact: true }).click();
  await (await picker).setFiles(path);
  const destination = page.locator('.polyglot-dialog').filter({ has: page.getByRole('combobox', { name: 'Notebook' }) });
  await destination.getByRole('button', { name: 'Import', exact: true }).click();
}

async function exportFile(name) {
  await liveEditor().waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), sourceButton('Export TOML').click()]);
  assert.equal(download.suggestedFilename(), name);
  return readFile(await download.path());
}

async function verifyBrowser(notebook) {
  const path = await realpath(browserPath);
  assert.match(path, /\\chrome\.exe$/i);
  browser = await chromium.launchPersistentContext(join(run, 'chrome-profile'), {
    executablePath: path, headless: true, chromiumSandbox: true, args: ['--no-first-run', '--disable-background-networking'],
  });
  page = browser.pages()[0];
  page.on('pageerror', error => browserErrors.push(error.stack ?? error.message));
  page.on('console', message => { if (message.type() === 'error') browserErrors.push(message.text()); });
  page.setDefaultTimeout(10000);
  await page.emulateMedia({ colorScheme: 'light' });
  await load();
  await chooseFiles('Import TOML directory…', fixtureRoot);
  await page.getByText('2 imported · 1 skipped · 1 failed', { exact: true }).waitFor();
  const results = page.locator('.polyglot-dialog');
  const leftRow = results.locator('li').filter({ hasText: 'fixtures/left/config.toml' });
  const rightRow = results.locator('li').filter({ hasText: 'fixtures/right/config.toml' });
  await leftRow.getByRole('button', { name: 'Open source' }).click();
  await rightRow.getByRole('button', { name: 'Open source' }).click();
  await results.getByRole('button', { name: 'Close' }).click();
  await liveEditor().waitFor();
  assert.match(await liveEditor().innerText(), /right/);
  assert.deepEqual(await exportFile('config.toml'), right);
  const leftDoc = await findDocument(notebook, ['fixtures', 'left', 'config.toml']);
  const rightDoc = await findDocument(notebook, ['fixtures', 'right', 'config.toml']);
  assert.notEqual(leftDoc.id, rightDoc.id);
  await openInTree(leftDoc, 'Open TOML source');
  assert.match(await liveEditor().innerText(), /Zürich/);
  assert.equal(await page.locator('.polyglot-source').count(), 2);
  assert.deepEqual(await exportFile('config.toml'), left);
  assert.ok(await liveEditor().locator('.cm-line span').count() > 0);
  assert.ok(await page.locator('.polyglot-source:visible .cm-lineNumbers').isVisible());
  await page.locator('.polyglot-source:visible').screenshot({ path: join(run, 'editor-light.png') });
  receipt.checks.push('Directory hierarchy, identical filenames in different folders, skipped Markdown, invalid UTF-8, and separate source tabs');

  await chooseFiles('Import TOML directory…', fixtureRoot);
  await page.getByText('2 collisions · 1 skipped · 1 failed', { exact: true }).waitFor();
  await results.getByRole('button', { name: 'Close' }).click();
  for (const [sample, bytes] of samples) assert.deepEqual(await readFile(sample), bytes);
  const parent = await findDocument(notebook, ['Selected parent']);
  const picker = page.waitForEvent('filechooser');
  await openInTree(parent, 'Import TOML file here…');
  await (await picker).setFiles(singlePath);
  await page.getByText('1 imported', { exact: true }).waitFor();
  await results.getByRole('button', { name: 'Close' }).click();
  assert.equal((await findDocument(notebook, ['Selected parent', 'single.toml'])).parentID, selection);
  receipt.checks.push('Repeated import reported all collisions and left original files unchanged; single-file import targeted the selected document');

  await liveEditor().locator('.cm-line').filter({ hasText: 'name =' }).click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+End');
  await page.keyboard.insertText('name = "Québec 東京"');
  await page.keyboard.press('Control+z');
  assert.match(await liveEditor().innerText(), /Zürich/);
  await page.keyboard.press('Control+y');
  await page.keyboard.press('Control+f');
  await page.locator('.polyglot-source:visible .cm-search input').first().waitFor();
  await page.keyboard.press('Escape');
  const failure = async route => {
    if (route.request().postData()?.includes('.commit.json')) return route.abort('failed');
    await route.continue();
  };
  await page.route('**/api/file/putFile', failure);
  await sourceButton('Save').click();
  await page.locator('.polyglot-source:visible [role="status"]').filter({ hasText: /failed to fetch|load failed|network/i }).waitFor();
  await sourceButton('Export TOML').click();
  const exportDialog = page.getByRole('dialog', { name: 'Export TOML' });
  const [committed] = await Promise.all([page.waitForEvent('download'), exportDialog.getByRole('button', { name: 'Export committed file' }).click()]);
  assert.deepEqual(await readFile(await committed.path()), left);
  await page.unroute('**/api/file/putFile', failure);
  await sourceButton('Save').click();
  await page.getByText('Saved and verified.', { exact: true }).waitFor();
  assert.deepEqual(await exportFile('config.toml'), changed);
  receipt.checks.push('Undo, redo, search, injected save failure, committed export, and byte-exact save retry');

  await sourceButton('Close').click();
  await api('/api/filetree/renameDocByID', { id: leftDoc.id, title: 'Relocated source' });
  await api('/api/filetree/moveDocsByID', { fromIDs: [leftDoc.id], toID: selection });
  await api('/api/sqlite/flushTransaction');
  await page.emulateMedia({ colorScheme: 'dark' });
  await restart();
  await load();
  const moved = await findDocument(notebook, ['Selected parent', 'Relocated source']);
  assert.equal(moved.id, leftDoc.id);
  await openInTree(moved, 'Open TOML source');
  await liveEditor().locator('.cm-line').filter({ hasText: 'Québec' }).waitFor();
  assert.deepEqual(await exportFile('config.toml'), changed);
  await page.locator('html[data-theme-mode="dark"]').waitFor({ state: 'attached' });
  await page.locator('.polyglot-source:visible').screenshot({ path: join(run, 'editor-dark.png') });
  receipt.checks.push('Original document ID, edited bytes, and original filename survived rename, move, and restart; light and dark editor rendered');

  await liveEditor().press('Control+End');
  await page.keyboard.insertText('\n# draft recovery');
  await page.getByText('Draft checkpointed. Save to commit it.').waitFor();
  await sourceButton('Close').click();
  await page.getByRole('dialog', { name: 'Close TOML source' }).getByRole('button', { name: 'Cancel' }).click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await toolbar().waitFor();
  if (!await liveEditor().isVisible()) await openInTree(moved, 'Open TOML source');
  await sourceButton('Restore draft').click();
  assert.match(await liveEditor().innerText(), /draft recovery/);
  await sourceButton('Close').click();
  const closeDialog = page.getByRole('dialog', { name: 'Close TOML source' });
  await closeDialog.getByRole('button', { name: 'Discard', exact: true }).click();
  await closeDialog.waitFor({ state: 'hidden' });
  await openInTree(moved, 'Open TOML source');
  await liveEditor().locator('.cm-line').filter({ hasText: 'Québec' }).waitFor();
  assert.deepEqual(await exportFile('config.toml'), changed);
  receipt.checks.push('Dirty close cancellation, draft recovery after reload, and discard preserved the committed revision');

  await verifyMarkdown(notebook, 'Markdown enabled');
  await setEnabled(false);
  await toolbar().waitFor({ state: 'detached' });
  await verifyMarkdown(notebook, 'Markdown disabled');
  await setEnabled(true);
  await toolbar().waitFor();
  await openInTree(moved, 'Open TOML source');
  await liveEditor().locator('.cm-line').filter({ hasText: 'Québec' }).waitFor();
  assert.deepEqual(await exportFile('config.toml'), changed);
  await sourceButton('Close').click();
  await api('/api/bazaar/uninstallBazaarPlugin', { packageName: pluginName });
  await toolbar().waitFor({ state: 'detached' });
  receipt.checks.push('Native Markdown import, open, and edit worked with and without Polyglot; disable, re-enable, and uninstall succeeded');
  await browser.close();
  browser = undefined;
  await verifyBackup(notebook, moved);
}

async function verifyMarkdown(notebook, title) {
  const path = join(run, `${title}.md`);
  await writeFile(path, 'Ordinary Markdown text.\n');
  await api('/api/import/importStdMd', { notebook, localPath: path, toPath: '/' });
  const doc = await findDocument(notebook, [title]);
  await load();
  const tree = page.locator('.sy__file');
  const row = tree.locator(`[data-node-id="${doc.id}"]`).first();
  const notebookRow = tree.getByText(displayName, { exact: true }).locator('xpath=ancestor-or-self::*[@role="treeitem"][1]');
  if (!await row.count() && await notebookRow.getAttribute('aria-expanded') !== 'true') {
    await notebookRow.locator('.b3-list-item__arrow').first().click();
  }
  await row.getByText(title, { exact: true }).dispatchEvent('click', { button: 0 });
  const activeNote = page.locator('.protyle:visible').filter({ has: page.locator('.protyle-title__input').filter({ hasText: new RegExp(`^${title}$`) }) });
  const editable = activeNote.locator('.protyle-wysiwyg [contenteditable="true"]').filter({ hasText: 'Ordinary Markdown text.' }).first();
  await editable.click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(' Edited in SiYuan.');
  await editable.press('Control+s');
  const exported = await retry(async () => {
    const result = await api('/api/export/exportMdContent', { id: doc.id });
    if (!result.content?.includes('Edited in SiYuan.')) throw new Error('Markdown edit pending');
    return result.content;
  }, /pending/);
  assert.match(exported, /Ordinary Markdown text\. Edited in SiYuan\./);
}

async function verifyBackup(notebook, doc) {
  const folder = join(run, 'backup');
  await mkdir(folder);
  const { name } = await api('/api/export/exportDataInFolder', { folder });
  assert.equal(name, basename(name));
  const backup = await readFile(join(folder, name));
  const entries = unzipSync(backup);
  const archivedStore = store.slice('/data'.length);
  assert.ok(Object.entries(entries).some(([path, bytes]) => path.includes(`${archivedStore}/sources/${doc.id}/`) && path.endsWith('.toml')
    && Buffer.from(bytes).equals(changed)));
  assert.ok(Object.keys(entries).some(path => path.endsWith(`${archivedStore}/anchors/${doc.id}.json`)));
  await api('/api/filetree/removeDocByID', { id: doc.id });
  await api('/api/sqlite/flushTransaction');
  const form = new FormData();
  form.append('file', new Blob([backup], { type: 'application/zip' }), name);
  await api('/api/import/importData', form);
  await restart();
  await api('/api/system/rebuildDataIndex');
  await retry(async () => {
    const { documents } = await api('/api/filetree/getDocPaths', { notebook, ids: [doc.id] });
    if (!documents?.length) throw new Error('Restored document index pending');
    assert.equal(documents[0].id, doc.id);
    assert.equal(documents[0].parentID, selection);
  }, /pending|indexing|not ready/);
  const files = await api('/api/file/readDir', { path: `${store}/sources/${doc.id}` });
  const head = files.filter(file => file.name.endsWith('.commit.json')).map(file => file.name).sort().at(-1);
  const response = await request('/api/file/getFile', { path: `${store}/sources/${doc.id}/${head.replace('.commit.json', '.toml')}` });
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), changed);
  receipt.checks.push('Native Data backup after uninstall contained source and anchor metadata; restore recovered the same document ID and bytes');
}

try {
  await start();
  receipt.hostVersion = await api('/api/system/version');
  assert.equal(receipt.hostVersion, '3.8.12');
  const { notebook: { id: notebook } } = await api('/api/notebook/createNotebook', { name: displayName });
  await api('/api/notebook/openNotebook', { notebook });
  await retry(() => docPath(notebook), /not ready|indexUnavailable/);
  await api('/api/filetree/createDocByParent', {
    id: selection, notebook, parentID: null, title: { format: 'plain', text: 'Selected parent' }, markdown: 'A native destination document.',
  });
  await install(browserPath === '--prepare-desktop' ? 'desktop' : 'browser-desktop');
  receipt.checks.push('The package ZIP installed through the native local package API in an isolated workspace');
  if (browserPath === '--prepare-desktop') receipt.prepared = { workspace, fixtureRoot, singlePath };
  else await verifyBrowser(notebook);
} catch (error) {
  receipt.error = error.message;
  if (browserErrors.length) receipt.browserErrors = browserErrors;
  if (page) await page.screenshot({ path: join(run, 'failure.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  await stop();
  await writeFile(join(run, 'kernel.log'), logs.replaceAll(authCode, '[verification auth]'));
  await writeFile(join(run, 'receipt.json'), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify({ run, ...receipt }, null, 2));
}
