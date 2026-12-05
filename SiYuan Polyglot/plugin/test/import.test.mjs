import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planInput } from '../src/files.ts';
import { importFiles, listAnchors, readAnchor } from '../src/import.ts';
import { RawSource } from '../src/storage.ts';

const notebook = '20261205000001-abc0001';
const root = { notebook, parentID: null };
const encoder = new TextEncoder();

function source(path, content = '# Édité\r\n[main]\nname = "東京"') {
  const bytes = typeof content === 'string' ? encoder.encode(content) : content;
  return { name: path.split('/').at(-1), webkitRelativePath: path, async arrayBuffer() { return bytes.slice().buffer; }, bytes };
}

function environment(encrypted = false) {
  const documents = new Map();
  const data = new Map();
  const files = {
    async read(path) { return data.get(path)?.slice() ?? null; },
    async put(path, bytes) { data.set(path, bytes.slice()); },
    async list(path) { return [...data.keys()].filter(key => key.startsWith(`${path}/`)).map(key => key.slice(path.length + 1)).filter(name => !name.includes('/')); },
    async remove(path) { data.delete(path); },
  };
  const host = {
    async list() { return [{ id: notebook, name: 'Notebook', encrypted, closed: false }]; },
    async resolve(target, title) {
      const matches = [...documents.values()].filter(doc => doc.parentID === target.parentID && doc.title.text === title);
      return { status: matches.length > 1 ? 'ambiguous' : matches.length ? 'resolved' : 'missing', resolved: matches[0] ?? null, nameConditions: [] };
    },
    async document(book, id) { return book === notebook ? documents.get(id) ?? null : null; },
    async markdown(id) { return documents.get(id).markdown; },
    async create(target, id, title, markdown) { documents.set(id, { ...target, id, title: { text: title }, markdown }); },
  };
  return { host, files, documents, data, async run(picked, directory, target = root) {
    const results = [];
    await importFiles(host, files, target, picked, directory, result => results.push(result));
    return results;
  } };
}

test('selection rejects traversal, unsupported extensions and duplicate relative paths', () => {
  const result = planInput([
    source('bundle/left/config.toml'), source('bundle/right/CONFIG.TOML'), source('bundle/left/Config.TOML'),
    source('bundle/../outside.toml'), source('bundle/. /file.toml'), source('bundle/a.md'),
  ], true);
  assert.deepEqual(result.map(entry => entry.outcome ?? entry.directories.join('/')),
    ['bundle/left', 'bundle/right', 'collision', 'skipped', 'skipped', 'skipped']);
});

test('tree import preserves hierarchy and exact bytes while isolating collisions and invalid UTF-8', async () => {
  const env = environment();
  const left = source('bundle/left/config.toml');
  const right = source('bundle/right/config.toml', '\ufeff# λ\n');
  const invalid = source('bundle/right/broken.toml', Uint8Array.of(0xff, 0xfe, 0x00));
  const original = [left.bytes.slice(), right.bytes.slice()];
  const imported = await env.run([left, source('bundle/notes.md'), invalid, right], true);
  assert.deepEqual(imported.map(result => result.outcome), ['imported', 'skipped', 'failed', 'imported']);
  const ids = [imported[0].anchorId, imported[3].anchorId];
  assert.notEqual(env.documents.get(ids[0]).parentID, env.documents.get(ids[1]).parentID);
  assert.deepEqual((await listAnchors(env.files)).sort(), ids.sort());
  const named = imported[0].anchorId;
  assert.equal((await readAnchor(env.files, named)).fileName, 'config.toml');
  assert.deepEqual((await new RawSource(env.files, named).read()).bytes, original[0]);
  const retry = await env.run([left, right], true);
  assert.deepEqual(retry.map(result => result.outcome), ['collision', 'collision']);
  assert.deepEqual([left.bytes, right.bytes], original);
});

test('retry resumes an anchor that exists after an interrupted raw commit', async () => {
  const env = environment();
  const fixture = source('records.toml');
  const put = env.files.put;
  env.files.put = async (path, bytes) => {
    if (path.endsWith('.commit.json')) throw new Error('interrupted');
    await put(path, bytes);
  };
  assert.equal((await env.run([fixture], false))[0].outcome, 'failed');
  const id = [...env.documents.keys()][0];
  assert.equal(await readAnchor(env.files, id), null);
  env.files.put = put;
  const [recovered] = await env.run([fixture], false);
  assert.equal(recovered.outcome, 'recovered');
  assert.equal(recovered.anchorId, id);
  assert.equal(env.documents.size, 1);
  assert.deepEqual((await new RawSource(env.files, id).read()).bytes, fixture.bytes);
  assert.equal([...env.data].some(([path]) => path.includes('/imports/') || path.endsWith('.partial')), false);
});

test('a lost native creation response reconciles the original ID and its anchor body', async () => {
  const env = environment();
  const create = env.host.create;
  env.host.create = async (...args) => { await create(...args); throw new Error('connection interrupted'); };
  const [imported] = await env.run([source('records.toml')], false);
  assert.equal(imported.outcome, 'imported');
  assert.equal(env.documents.size, 1);
  assert.ok(await readAnchor(env.files, imported.anchorId));
});

test('encrypted destinations fail before any imported content is written', async () => {
  const env = environment(true);
  await assert.rejects(env.run([source('secret.toml')], false), /unencrypted notebook/);
  assert.equal(env.data.size, 0);
  assert.equal(env.documents.size, 0);
});
