export interface Settings {
  python: string; notebook: string; parentId: string; tools: Record<string, string>;
  ocrLanguage: string; modelPath: string; speechLanguage: string;
  catalog?: {docId: string; avId: string; blockId: string; viewId: string};
}
export interface Options {ocr: boolean; transcribe: boolean; originalOnly: boolean}
export interface SourceFile {path: string; name: string; size: number; format: string; family: string; sha256: string; missing: string[]}
export interface Asset {id: string; path: string; name: string; label: string; sha256: string; size: number}
export interface Section {key: string; title: string; markdown: string}
export interface Result {
  schema: number; sha256: string; title: string; sourcePath: string; filename: string;
  format: string; family: string; size: number; original: string; assets: Asset[];
  sections: Section[]; metadata: Record<string, unknown>; warnings: string[]; status: string;
}
export interface DocumentState {id?: string; path: string; attempted?: boolean; inputHash: string; canonicalHash?: string}
export interface PublishState {
  notebook: string; rootPath: string; overview?: DocumentState;
  uploads: Record<string, string>; documents: Record<string, DocumentState>;
  receipts: Record<string, string>; itemId?: string;
}
export interface Job {
  id: string; file: SourceFile; options: Options; status: 'queued'|'running'|'failed'|'cancelled'|'complete';
  stage: string; message?: string; started?: number; result?: Result; publication?: PublishState;
  reconvert?: boolean; revision?: string; settings: Settings;
}
export interface Store {schema: 1; jobs: Job[]; artifacts: Record<string, string>}
export interface Api {post<T = any>(path: string, body: unknown): Promise<T>; upload(asset: Asset): Promise<string>}
export const defaults: Settings = {python: '', notebook: '', parentId: '', tools: {}, ocrLanguage: 'eng', modelPath: '', speechLanguage: ''};
