import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RawSource } from '../src/storage.ts';

const fixture = new TextEncoder().encode('\ufeff# TOML\r\ncity = "Zürich"\n');
const edited = new TextEncoder().encode('city = "Québec"\r\n');

function sandbox() {
  const data = new Map();
  const files = {
    async read(path) { return data.get(path) ?? null; },
    async put(path, bytes) { data.set(path, Uint8Array.from(bytes)); },
    async list(path) { return [...data.keys()].filter(key => key.startsWith(`${path}/`)).map(key => key.slice(path.length + 1)); },
    async remove(path) { data.delete(path); },
  };
  return { data, files, source: new RawSource(files, '20261205000000-phase00') };
}

test('initial and edited bytes are hash-verified and stale writers cannot overwrite', async () => {
  const { source } = sandbox();
  assert.equal(await source.read(), null);
  const initial = await source.commit(fixture, null);
  const saved = await source.commit(edited, initial.token);
  assert.deepEqual((await source.read()).bytes, edited);
  assert.deepEqual((await source.readRevision(initial.token)).bytes, fixture);
  assert.equal(saved.parent, initial.token);
  await assert.rejects(source.commit(fixture, initial.token), /source changed/);
});

test('failure before the commit marker preserves the previous revision and draft', async () => {
  const { source, files } = sandbox();
  const initial = await source.commit(fixture, null);
  await source.writeDraft(initial.token, edited);
  const put = files.put;
  files.put = async (path, bytes) => {
    if (path.endsWith('.commit.json')) throw new Error('interrupted');
    await put(path, bytes);
  };
  await assert.rejects(source.commit(edited, initial.token), /interrupted/);
  assert.deepEqual((await source.read()).bytes, fixture);
  assert.deepEqual(await source.readDraft(initial.token), edited);
  files.put = put;
  const saved = await source.commit(edited, initial.token);
  assert.deepEqual((await source.read()).bytes, edited);
  assert.equal(saved.parent, initial.token);
});

test('a lost response after marker creation reconciles with the saved bytes', async () => {
  const { source, files } = sandbox();
  const initial = await source.commit(fixture, null);
  const put = files.put;
  files.put = async (path, bytes) => {
    await put(path, bytes);
    if (path.endsWith('.commit.json')) throw new Error('response lost');
  };
  const saved = await source.commit(edited, initial.token);
  assert.equal((await source.read()).token, saved.token);
});

test('a damaged revision fails closed and an earlier revision can be verified independently', async () => {
  const { source, data } = sandbox();
  const initial = await source.commit(fixture, null);
  const saved = await source.commit(edited, initial.token);
  data.set(`${source.directory}/${saved.token}.toml`, fixture);
  await assert.rejects(source.read(), /integrity check failed/);
  assert.deepEqual((await source.readRevision(initial.token)).bytes, fixture);
});
