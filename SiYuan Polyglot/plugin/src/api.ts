import type { WorkspaceFiles } from './storage.ts';

type ApiResult<T> = { code: number; msg: string; data: T };

export class SiYuanError extends Error {
  readonly code: number;

  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

async function unpack<T>(endpoint: string, response: Response): Promise<T> {
  if (!response.ok) throw new Error(`${endpoint} returned HTTP ${response.status}.`);
  const body = await response.text();
  if (!body) throw new Error(`${endpoint} returned an empty response.`);
  const result = JSON.parse(body) as ApiResult<T>;
  if (result.code !== 0) throw new SiYuanError(result.code, `${endpoint}: ${result.msg}`);
  return result.data;
}

export async function post<T>(endpoint: string, body: object): Promise<T> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return unpack(endpoint, response);
}

export const workspaceFiles: WorkspaceFiles = {
  async read(path) {
    const response = await fetch('/api/file/getFile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Reading workspace data returned HTTP ${response.status}.`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (response.headers.get('Content-Type')?.startsWith('application/json')) {
      const body = JSON.parse(new TextDecoder().decode(bytes)) as Partial<ApiResult<unknown>>;
      if (body?.data === null && typeof body.msg === 'string' && typeof body.code === 'number') {
        if (body.code === 404) return null;
        throw new Error(`Reading workspace data returned SiYuan error ${body.code}.`);
      }
    }
    return bytes;
  },
  async put(path, bytes) {
    const form = new FormData();
    form.append('path', path);
    form.append('isDir', 'false');
    form.append('file', new Blob([Uint8Array.from(bytes)]), 'polyglot.bin');
    await unpack('/api/file/putFile', await fetch('/api/file/putFile', { method: 'POST', body: form }));
  },
  async list(path) {
    try {
      const entries = await post<{ name: string; isDir: boolean }[]>('/api/file/readDir', { path });
      return entries.filter(entry => !entry.isDir).map(entry => entry.name);
    } catch (error) {
      if (error instanceof SiYuanError && error.code === 404) return [];
      throw error;
    }
  },
  async remove(path) {
    await post('/api/file/removeFile', { path });
  },
};
