import { planInput, safeTitle, type ImportResult, type InputFile, type PickedFile } from './files.ts';
import { formatForFile, tomlFormat } from './format.ts';
import { allocateId, assertWritableNotebook, type Destination, type NotebookHost, type Resolution } from './notebook.ts';
import { decodeSource } from './source.ts';
import { documentIdPattern, RawSource, sha256, storageRoot, type WorkspaceFiles } from './storage.ts';

export const anchorsPath = `${storageRoot}/anchors`;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const digestPattern = /^[0-9a-f]{64}$/;

export type Anchor = { version: 1; id: string; fileName: string; format: typeof tomlFormat.id };
type Pending = Anchor & Destination & { sha256: string };

export function problem(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isAnchor(value: Partial<Anchor> | null, id: string): value is Anchor {
  return !!value && value.version === 1 && value.id === id && documentIdPattern.test(id)
    && value.format === tomlFormat.id && typeof value.fileName === 'string'
    && safeTitle(value.fileName) && !!formatForFile(value.fileName);
}

function anchorPath(id: string): string {
  if (!documentIdPattern.test(id)) throw new Error('Invalid SiYuan document ID.');
  return `${anchorsPath}/${id}.json`;
}

export async function readAnchor(files: WorkspaceFiles, id: string): Promise<Anchor | null> {
  const bytes = await files.read(anchorPath(id));
  if (!bytes) return null;
  const record = JSON.parse(decoder.decode(bytes)) as Partial<Anchor> | null;
  if (!isAnchor(record, id)) throw new Error('The source record is invalid. Recover the committed TOML from plugin storage.');
  return record;
}

export async function listAnchors(files: WorkspaceFiles): Promise<string[]> {
  return (await files.list(anchorsPath))
    .filter(name => name.endsWith('.json')).map(name => name.slice(0, -'.json'.length))
    .filter(id => documentIdPattern.test(id));
}

function marker(id: string): string {
  return `SiYuan Polyglot source ID: ${id}`;
}

async function putRecord(files: WorkspaceFiles, path: string, value: object) {
  const payload = encoder.encode(JSON.stringify(value));
  const digest = await sha256(payload);
  try {
    await files.put(path, payload);
  } catch (error) {
    const written = await files.read(path);
    if (!written || await sha256(written) !== digest) throw error;
    return;
  }
  const written = await files.read(path);
  if (!written || await sha256(written) !== digest) throw new Error('The source record could not be verified.');
}

async function createConfirmed(host: NotebookHost, destination: Destination, id: string, title: string, resolution: Resolution) {
  const description = `${marker(id)}\n\nOpen this TOML file from **Plugin → Open TOML source** in the document tree. Preserve a TOML export or a SiYuan Data backup before removing the plugin.`;
  try {
    await host.create(destination, id, title, description, resolution);
  } catch (error) {
    const doc = await host.document(destination.notebook, id);
    if (!doc || doc.parentID !== destination.parentID || doc.title.text !== title
      || !(await host.markdown(id)).includes(marker(id))) throw error;
  }
}

async function folder(host: NotebookHost, destination: Destination, title: string): Promise<string> {
  const result = await host.resolve(destination, title);
  if (result.status === 'resolved' && result.resolved) return result.resolved.id;
  if (result.status !== 'missing') throw new Error(`The folder “${title}” has multiple matches in SiYuan.`);
  const id = allocateId();
  try {
    await host.create(destination, id, title, 'Folder for imported TOML files.', result);
  } catch (error) {
    const doc = await host.document(destination.notebook, id);
    if (!doc || doc.parentID !== destination.parentID || doc.title.text !== title) throw error;
  }
  return id;
}

async function importFile(host: NotebookHost, files: WorkspaceFiles, destination: Destination, input: InputFile): Promise<ImportResult> {
  const bytes = new Uint8Array(await input.file.arrayBuffer());
  decodeSource(bytes);
  const digest = await sha256(bytes);
  let parentID = destination.parentID;
  for (const directory of input.directories) parentID = await folder(host, { notebook: destination.notebook, parentID }, directory);
  const target = { notebook: destination.notebook, parentID };
  const resolution = await host.resolve(target, input.name);
  const key = await sha256(encoder.encode(JSON.stringify([target.notebook, target.parentID, input.name])));
  const journalPath = `${storageRoot}/imports/${key}.json`;
  const previous = await files.read(journalPath);
  let pending: Pending;
  if (previous) {
    pending = JSON.parse(decoder.decode(previous)) as Pending;
    if (!isAnchor(pending, pending?.id) || pending.notebook !== target.notebook || pending.parentID !== target.parentID
      || pending.fileName !== input.name || !digestPattern.test(pending.sha256)) throw new Error('The interrupted import record is invalid.');
    if (pending.sha256 !== digest) return { path: input.path, outcome: 'collision', detail: 'A different file is pending at this destination.' };
  } else {
    if (resolution.status !== 'missing') return { path: input.path, outcome: 'collision', detail: 'A document at this destination already exists.' };
    pending = { version: 1, id: allocateId(), fileName: input.name, format: tomlFormat.id, sha256: digest, ...target };
    await putRecord(files, journalPath, pending);
  }

  const source = new RawSource(files, pending.id);
  const stagePath = `${source.directory}/import.toml.partial`;
  const head = await source.read();
  if (head && (head.parent !== null || head.sha256 !== digest)) throw new Error('The pending source has changed. Use its recovery files.');
  if (!head) {
    let staged = await files.read(stagePath);
    if (!staged || await sha256(staged) !== digest) {
      await files.put(stagePath, bytes);
      staged = await files.read(stagePath);
    }
    if (!staged || await sha256(staged) !== digest) throw new Error('The staged file could not be verified.');
  }

  if (resolution.status === 'resolved' && resolution.resolved?.id === pending.id) {
    if (!(await host.markdown(pending.id)).includes(marker(pending.id))) throw new Error('The pending document does not identify this source.');
  } else if (resolution.status === 'missing') {
    await createConfirmed(host, target, pending.id, input.name, resolution);
  } else {
    return { path: input.path, outcome: 'collision', detail: 'The pending import cannot replace the document now at this destination.' };
  }

  if (!head) await source.commit(bytes, null);
  const anchor: Anchor = { version: 1, id: pending.id, fileName: input.name, format: tomlFormat.id };
  await putRecord(files, anchorPath(anchor.id), anchor);
  let detail: string | undefined;
  try {
    if (await files.read(stagePath)) await files.remove(stagePath);
    await files.remove(journalPath);
  } catch {
    detail = 'Source saved. Temporary import records remain in plugin storage.';
  }
  return { path: input.path, outcome: previous ? 'recovered' : 'imported', anchorId: anchor.id, detail };
}

export async function importFiles(host: NotebookHost, files: WorkspaceFiles, destination: Destination,
  picked: Iterable<PickedFile>, directory: boolean, onResult: (result: ImportResult) => void) {
  await assertWritableNotebook(host, destination.notebook);
  if (destination.parentID !== null && (!(await host.document(destination.notebook, destination.parentID)))) {
    throw new Error('The selected parent document no longer exists in this notebook.');
  }
  for (const input of planInput(picked, directory)) {
    if (!('file' in input)) {
      onResult(input);
      continue;
    }
    try {
      onResult(await importFile(host, files, destination, input));
    } catch (error) {
      onResult({ path: input.path, outcome: 'failed', detail: problem(error) });
    }
  }
}
