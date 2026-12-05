import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { post, workspaceFiles } from '../src/api.ts';
import { RawSource, storageRoot } from '../src/storage.ts';
import { installProbePackage, runBrowserProbe } from './probe-browser.mjs';

const binaryArgument = process.argv[2];
const browserArgument = process.argv[3];
if (process.platform !== 'win32' || !binaryArgument || !isAbsolute(binaryArgument)) {
  throw new Error('Supply the full path to the installed Windows SiYuan-Kernel.exe.');
}
const kernel = await realpath(binaryArgument);
if (!/\\siyuan-kernel\.exe$/i.test(kernel)) throw new Error('Use the standalone SiYuan kernel executable.');
const help = execFileSync(kernel, ['serve', '--help'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
if (!/--home-dir\s/.test(help)) throw new Error('The kernel must support an isolated --home-dir.');
const parent = fileURLToPath(new URL('../.runs/', import.meta.url));
await mkdir(parent, { recursive: true });
assert.equal((await realpath(parent)).toLowerCase(), resolve(parent).toLowerCase());
const run = await mkdtemp(join(parent, 'kernel-'));
const workspace = join(run, 'workspace');
const profile = join(run, 'profile');
const roaming = join(profile, 'AppData', 'Roaming');
const local = join(profile, 'AppData', 'Local');
const temp = join(profile, 'Temp');
await Promise.all([workspace, roaming, local, temp].map(path => mkdir(path, { recursive: true })));

const freePort = await new Promise((accept, reject) => {
  const socket = createServer();
  socket.on('error', reject);
  socket.listen(0, '127.0.0.1', () => {
    const { port } = socket.address();
    socket.close(error => error ? reject(error) : accept(port));
  });
});
const origin = `http://127.0.0.1:${freePort}`;
const authCode = randomBytes(24).toString('hex');
const nativeFetch = globalThis.fetch;
const receipt = { checks: [] };
let cookie = '';
let child;
let logs = '';

globalThis.fetch = async (request, options) => {
  assert.equal(typeof request, 'string');
  assert.ok(request.startsWith('/api/'), 'Kernel probe requests must use local API paths.');
  const headers = new Headers(options?.headers);
  headers.set('Origin', origin);
  if (cookie) headers.set('Cookie', cookie);
  const response = await nativeFetch(`${origin}${request}`, { ...options, headers, signal: AbortSignal.timeout(8000) });
  if (response.headers.has('Set-Cookie')) cookie = response.headers.get('Set-Cookie').split(';')[0];
  return response;
};

async function start() {
  cookie = '';
  let failure;
  const resources = dirname(dirname(kernel));
  child = spawn(kernel, ['serve', '--home-dir', profile, '--workspace', workspace, '--wd', resources,
    '--port', String(freePort), '--fixed-port=false', '--accessAuthCode', authCode, '--lang', 'en'], {
    cwd: run,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      USERPROFILE: profile,
      APPDATA: roaming,
      LOCALAPPDATA: local,
      TMP: temp,
      TEMP: temp,
    },
  });
  child.on('error', error => { failure = error; });
  for (const output of [child.stdout, child.stderr]) output.on('data', bytes => { logs += bytes.toString(); });
  let lastLoginError = 'No session cookie returned';
  let booted = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (failure) throw failure;
    if (child.exitCode !== null) throw new Error(`SiYuan kernel exited with code ${child.exitCode}.`);
    try {
      if (!cookie) await post('/api/system/loginAuth', { authCode });
      if (cookie && (await post('/api/system/bootProgress', {})).progress >= 100) {
        booted = true;
        break;
      }
    } catch (error) {
      lastLoginError = error.cause?.code ?? error.message;
    }
    await delay(200);
  }
  if (!cookie) throw new Error(`The isolated kernel did not accept authentication (${lastLoginError}).`);
  if (!booted) throw new Error('The isolated kernel did not report boot completion.');
  const registered = JSON.parse(await readFile(join(profile, '.config', 'siyuan', 'workspace.json'), 'utf8'));
  assert.deepEqual(registered, [workspace], 'The kernel must register only the generated test workspace.');
}

async function stop() {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const processExited = new Promise(accept => child.once('exit', accept));
  child.kill();
  await processExited;
}

async function makeDirectory(path) {
  const form = new FormData();
  form.append('path', path);
  form.append('isDir', 'true');
  const response = await fetch('/api/file/putFile', { method: 'POST', body: form });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.code, 0, result.msg);
}

const anchorId = '20261205000000-phase00';
const parentId = '20261205000001-phase00';
const encode = value => new TextEncoder().encode(value);
const fixture = encode('\ufeff# TOML Phase 0\r\n[city]\nname = "Zürich 東京"\r\nnotes = """\nhello\r\n"""');
const edited = encode('\ufeff# TOML Phase 0\r\n[city]\nname = "Québec 東京"\r\nnotes = """\nhello\r\n"""');

async function verifyKernel(notebook, source) {
  const initial = await source.commit(fixture, null);
  assert.deepEqual((await source.read()).bytes, fixture);
  receipt.checks.push('Original UTF-8 BOM and mixed newlines survived the managed file API');

  const anchor = await post('/api/filetree/createDocByParent', {
    id: anchorId, notebook, parentID: null,
    title: { format: 'plain', text: 'polyglot-phase0.toml' },
    nameConditions: [{ parentID: null, title: 'polyglot-phase0.toml', expectedID: null }],
    markdown: 'Disposable Phase 0 anchor.',
  });
  assert.equal(anchor.id, anchorId);
  const anchorPath = await post('/api/filetree/getPathByID', { id: anchorId });
  assert.equal(anchorPath.notebook, notebook);
  receipt.checks.push('Native anchor created with its preallocated ID');

  await source.writeDraft(initial.token, edited);
  const interrupted = new RawSource({
    ...workspaceFiles,
    async put(path, bytes) {
      if (path.endsWith('.commit.json')) throw new Error('Injected interruption before the commit marker.');
      await workspaceFiles.put(path, bytes);
    },
  }, anchorId);
  await assert.rejects(interrupted.commit(edited, initial.token), /Injected interruption/);
  assert.deepEqual((await source.read()).bytes, fixture);
  assert.deepEqual(await source.readDraft(initial.token), edited);
  const latest = await source.commit(edited, initial.token);
  await source.removeDraft(initial.token);
  assert.deepEqual(latest.bytes, edited);
  receipt.checks.push('Interrupted promotion retained the initial revision and checkpoint, then a retry committed');

  await post('/api/filetree/renameDocByID', { id: anchorId, title: 'Renamed Phase 0 fixture' });
  const parent = await post('/api/filetree/createDocByParent', {
    id: parentId, notebook, parentID: null,
    title: { format: 'plain', text: 'Relocated fixtures' }, markdown: '',
  });
  assert.equal(parent.id, parentId);
  await post('/api/filetree/moveDocsByID', { fromIDs: [anchorId], toID: parentId });
  await post('/api/sqlite/flushTransaction', {});
  await stop();
  await start();
  const relocated = await post('/api/filetree/getPathByID', { id: anchorId });
  assert.equal(relocated.notebook, notebook);
  assert.ok(relocated.path.includes(parentId));
  assert.equal(await post('/api/filetree/getHPathByID', { id: anchorId }), '/Relocated fixtures/Renamed Phase 0 fixture');
  assert.deepEqual((await source.read()).bytes, edited);
  receipt.checks.push('Renamed and moved anchor resolved to the edited bytes after a kernel restart');

  await post('/api/repo/initRepoKey', {});
  const snapshot = await post('/api/repo/createSnapshot', { memo: 'Polyglot Phase 0', fullCheck: true });
  assert.match(snapshot.id, /^[0-9a-f]+$/i);
  const { snapshots } = await post('/api/repo/getRepoSnapshots', { page: 1, id: snapshot.id, includeFiles: true });
  const indexed = JSON.stringify(snapshots);
  receipt.localSnapshotIncludesSource = indexed.includes(`${latest.token}.toml`);
  receipt.localSnapshotIncludesCommitMarker = indexed.includes(`${latest.token}.commit.json`);

  const backupFolder = join(run, 'backup');
  await mkdir(backupFolder);
  const { name } = await post('/api/export/exportDataInFolder', { folder: backupFolder });
  assert.equal(name, basename(name));
  const backup = await readFile(join(backupFolder, name));
  const entries = unzipSync(backup);
  const archiveSource = Object.entries(entries).find(([path]) => path.endsWith(`/${anchorId}/${latest.token}.toml`));
  assert.deepEqual(archiveSource?.[1], edited);
  assert.ok(Object.keys(entries).some(path => path.endsWith(`/${parentId}/${anchorId}.sy`)));
  receipt.checks.push('SiYuan native Data export included the relocated anchor and byte-exact committed source');

  await post('/api/filetree/removeDocByID', { id: anchorId });
  await post('/api/sqlite/flushTransaction', {});
  assert.deepEqual((await source.read()).bytes, edited);
  assert.deepEqual(await source.readDraft(latest.token), null);
  await writeFile(join(run, 'recovered.toml'), (await source.read()).bytes);
  receipt.checks.push('Anchor deletion left the verified source recoverable from managed storage');

  const form = new FormData();
  form.append('file', new Blob([backup], { type: 'application/zip' }), name);
  const restored = await fetch('/api/import/importData', { method: 'POST', body: form });
  assert.equal(restored.status, 200);
  const result = await restored.json();
  assert.equal(result.code, 0, result.msg);
  await stop();
  await start();
  await post('/api/system/rebuildDataIndex', {});
  for (let attempt = 0; ; attempt++) {
    try {
      assert.deepEqual(await post('/api/filetree/getPathByID', { id: anchorId }), relocated);
      break;
    } catch (error) {
      if (attempt >= 40 || !/indexing|tree not found/i.test(error.message)) throw error;
      await delay(250);
    }
  }
  assert.deepEqual((await source.read()).bytes, edited);
  receipt.checks.push('Restoring the native Data export recovered the same document ID, placement and committed source');
  receipt.hashes = { imported: initial.sha256, recovered: latest.sha256 };
}

try {
  await start();
  receipt.version = await post('/api/system/version', {});
  assert.equal(receipt.version, '3.8.12');
  const { notebook: { id: notebook } } = await post('/api/notebook/createNotebook', { name: 'Polyglot Phase 0' });
  await post('/api/notebook/openNotebook', { notebook });
  for (let attempt = 0; ; attempt++) {
    try {
      await post('/api/filetree/resolveDocPath', { notebook, start: { kind: 'root' }, segments: [] });
      break;
    } catch (error) {
      if (attempt >= 20 || !/not ready|indexUnavailable/i.test(error.message)) throw error;
      await delay(250);
    }
  }
  const source = new RawSource(workspaceFiles, anchorId);
  await makeDirectory(source.directory);
  assert.equal(await workspaceFiles.read(`${source.directory}/missing`), null);
  const emptyPath = `${source.directory}/empty.toml`;
  await workspaceFiles.put(emptyPath, new Uint8Array());
  assert.deepEqual(await workspaceFiles.read(emptyPath), new Uint8Array());
  await workspaceFiles.remove(emptyPath);
  await workspaceFiles.put(`${storageRoot}/experiment.json`, encode(JSON.stringify({
    purpose: 'polyglot-disposable-phase0', notebookId: notebook, anchorId,
  })));
  await writeFile(join(run, 'fixture.toml'), fixture);
  if (browserArgument === '--prepare-desktop') {
    await installProbePackage('desktop');
    receipt.workspace = workspace;
    receipt.fixture = join(run, 'fixture.toml');
    receipt.checks.push('Prepared the isolated workspace and installed the prototype for the Electron desktop experiment');
  } else if (browserArgument) {
    await runBrowserProbe({ browserArgument, origin, authCode, run, anchorId, source,
      fixture, edited, receipt, restart: async () => { await stop(); await start(); } });
  } else {
    await verifyKernel(notebook, source);
  }
} catch (error) {
  receipt.error = error.message;
  throw error;
} finally {
  await stop();
  await writeFile(join(run, 'kernel.log'), logs.replaceAll(authCode, '[probe auth]'));
  await writeFile(join(run, 'receipt.json'), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify({ run, ...receipt }, null, 2));
}
