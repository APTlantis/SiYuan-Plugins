export const storageRoot = '/data/storage/petal/siyuan-polyglot';
export const documentIdPattern = /^\d{14}-[a-z0-9]{7}$/;
const tokenPattern = /^\d{8}-[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/;
const utf8 = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export interface WorkspaceFiles {
  read(path: string): Promise<Uint8Array | null>;
  put(path: string, bytes: Uint8Array): Promise<void>;
  list(path: string): Promise<string[]>;
  remove(path: string): Promise<void>;
}

type Marker = { token: string; parent: string | null; sha256: string };
export type Revision = Marker & { bytes: Uint8Array };

export async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function parseMarker(bytes: Uint8Array, expectedToken: string): Marker {
  const marker = JSON.parse(decoder.decode(bytes)) as Marker;
  if (!marker || marker.token !== expectedToken || !/^[\da-f]{64}$/.test(marker.sha256)
      || (marker.parent !== null && !tokenPattern.test(marker.parent))) {
    throw new Error(`Unreadable revision marker ${expectedToken}.`);
  }
  return marker;
}

export class RawSource {
  readonly directory: string;
  private readonly files: WorkspaceFiles;

  constructor(files: WorkspaceFiles, id: string) {
    if (!documentIdPattern.test(id)) throw new Error('Invalid SiYuan document ID.');
    this.directory = `${storageRoot}/sources/${id}`;
    this.files = files;
  }

  async read(): Promise<Revision | null> {
    const entries = await this.files.list(this.directory);
    const tokens = entries.filter(name => name.endsWith('.commit.json'))
      .map(name => name.slice(0, -'.commit.json'.length));
    if (tokens.some(token => !tokenPattern.test(token))) throw new Error('Unexpected commit marker name.');
    let head: Marker | null = null;
    for (const token of tokens.sort()) {
      const generation = Number(token.slice(0, 8));
      const expected = head ? Number(head.token.slice(0, 8)) + 1 : 1;
      if (generation !== expected) throw new Error('Source history has a missing or conflicting revision.');
      const revision = await this.readMarker(token);
      if (revision.parent !== (head?.token ?? null)) throw new Error('Source revision history has diverged.');
      head = revision;
    }
    return head ? this.readBytes(head) : null;
  }

  async readRevision(token: string): Promise<Revision> {
    return this.readBytes(await this.readMarker(token));
  }

  private async readMarker(token: string): Promise<Marker> {
    if (!tokenPattern.test(token)) throw new Error('Invalid revision ID.');
    const markerBytes = await this.files.read(`${this.directory}/${token}.commit.json`);
    if (!markerBytes) throw new Error(`Missing revision marker ${token}.`);
    return parseMarker(markerBytes, token);
  }

  private async readBytes(marker: Marker): Promise<Revision> {
    const bytes = await this.files.read(`${this.directory}/${marker.token}.toml`);
    if (!bytes || await sha256(bytes) !== marker.sha256) throw new Error(`Source integrity check failed for ${marker.token}.`);
    return { ...marker, bytes };
  }

  async commit(bytes: Uint8Array, expected: string | null): Promise<Revision> {
    const head = await this.read();
    if ((head?.token ?? null) !== expected) throw new Error('Stored source changed. Your edit has not been committed.');
    const generation = head ? Number(head.token.slice(0, 8)) + 1 : 1;
    if (generation > 99999999) throw new Error('The source revision limit was reached. Export the source before continuing.');
    const token = `${String(generation).padStart(8, '0')}-${crypto.randomUUID()}`;
    const marker: Marker = { token, parent: expected, sha256: await sha256(bytes) };
    const sourcePath = `${this.directory}/${token}.toml`;
    await this.files.put(sourcePath, bytes);
    const staged = await this.files.read(sourcePath);
    if (!staged || await sha256(staged) !== marker.sha256) throw new Error('The staged source failed verification.');
    if (((await this.read())?.token ?? null) !== expected) throw new Error('Stored source changed. Your edit has not been committed.');
    const markerPath = `${this.directory}/${token}.commit.json`;
    try {
      await this.files.put(markerPath, utf8.encode(JSON.stringify(marker)));
    } catch (error) {
      const written = await this.files.read(markerPath);
      if (!written) throw error;
    }
    const verified = await this.read();
    if (verified?.token !== token) throw new Error('A different revision became current. Your draft is available for recovery.');
    return verified;
  }

  async readDraft(base: string): Promise<Uint8Array | null> {
    return this.files.read(this.draftPath(base));
  }

  async draftBases(): Promise<string[]> {
    const suffix = '.draft.toml';
    return (await this.files.list(this.directory))
      .filter(name => name.endsWith(suffix))
      .map(name => name.slice(0, -suffix.length))
      .filter(token => tokenPattern.test(token))
      .sort().reverse();
  }

  async writeDraft(base: string, bytes: Uint8Array): Promise<void> {
    const path = this.draftPath(base);
    await this.files.put(path, bytes);
    const persisted = await this.files.read(path);
    if (!persisted || await sha256(persisted) !== await sha256(bytes)) throw new Error('Draft could not be verified.');
  }

  async removeDraft(base: string): Promise<void> {
    const path = this.draftPath(base);
    if (await this.files.read(path) !== null) await this.files.remove(path);
  }

  private draftPath(base: string): string {
    if (!tokenPattern.test(base)) throw new Error('Invalid draft base revision.');
    return `${this.directory}/${base}.draft.toml`;
  }
}
