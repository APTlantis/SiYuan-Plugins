import { post } from './api.ts';
import { documentIdPattern } from './storage.ts';

export type Destination = { notebook: string; parentID: string | null };
export type Notebook = { id: string; name: string; closed: boolean; encrypted: boolean };
type Document = { id: string; notebook: string; parentID: string | null; title: { text: string } };
type NameCondition = { parentID: string | null; title: string; expectedID: string | null };

export type Resolution = {
  status: 'resolved' | 'missing' | 'ambiguous';
  resolved: Document | null;
  nameConditions: NameCondition[];
};

export interface NotebookHost {
  list(): Promise<Notebook[]>;
  resolve(destination: Destination, title: string): Promise<Resolution>;
  document(notebook: string, id: string): Promise<Document | null>;
  markdown(id: string): Promise<string>;
  create(destination: Destination, id: string, title: string, markdown: string, resolution: Resolution): Promise<void>;
}

export const notebookHost: NotebookHost = {
  async list() {
    const data = await post<{ notebooks: Notebook[] | null } | null>('/api/notebook/lsNotebooks', {});
    return data?.notebooks ?? [];
  },
  resolve(destination, title) {
    return post('/api/filetree/resolveDocPath', {
      notebook: destination.notebook,
      start: destination.parentID ? { kind: 'document', id: destination.parentID } : { kind: 'root' },
      segments: [title],
    });
  },
  async document(notebook, id) {
    const result = await post<{ documents: Document[] | null; missingIDs: string[] | null }>('/api/filetree/getDocPaths', {
      notebook, ids: [id],
    });
    const doc = result.documents?.find(item => item.id === id);
    if (doc) return doc;
    if (result.missingIDs?.includes(id)) return null;
    throw new Error('SiYuan did not confirm the document state.');
  },
  async markdown(id) {
    return (await post<{ kramdown: string }>('/api/block/getBlockKramdown', { id })).kramdown;
  },
  async create(destination, id, title, markdown, resolution) {
    const result = await post<{ id: string }>('/api/filetree/createDocByParent', {
      ...destination, id, title: { format: 'plain', text: title }, markdown,
      nameConditions: resolution.nameConditions,
      listDocTree: true,
    });
    if (result.id !== id) throw new Error('SiYuan returned a different document ID.');
  },
};

export function writableNotebook(notebook: Notebook): boolean {
  return documentIdPattern.test(notebook.id) && !notebook.closed && notebook.encrypted === false;
}

export async function assertWritableNotebook(host: NotebookHost, id: string) {
  const notebook = (await host.list()).find(item => item.id === id);
  if (!notebook || !writableNotebook(notebook)) throw new Error('Choose an open, unencrypted notebook. Polyglot source is stored outside notebook encryption.');
}

export function allocateId(): string {
  const date = new Date();
  const stamp = [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()]
    .map(part => String(part).padStart(2, '0')).join('');
  const random = crypto.getRandomValues(new Uint8Array(7));
  return `${stamp}-${[...random].map(value => (value % 36).toString(36)).join('')}`;
}
