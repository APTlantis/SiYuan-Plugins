import {createHash, randomBytes} from 'node:crypto';
import type {Settings} from './types';
export function unquotePath(value:string):string {
  const trimmed=value.trim();
  return /^(".*"|'.*')$/.test(trimmed) ? trimmed.slice(1,-1).trim() : trimmed;
}
export function normalizeSettings(settings:Settings):Settings {
  return {...settings,python:unquotePath(settings.python || ''),modelPath:unquotePath(settings.modelPath || ''),
    tools:Object.fromEntries(Object.entries(settings.tools || {}).map(([key,value])=>[key,unquotePath(value)]))};
}
export const hash = (value: string) => createHash('sha256').update(value).digest('hex');
// SiYuan changes block IDs/timestamps/IAL metadata during API writes and indexing.
// Protect editable Markdown content without mistaking those bookkeeping changes for edits.
export const contentHash = (value:string) => hash(value.replace(/^\s*\{:[^\n]*\}\s*$/gm,'').trim());
export function nodeId(): string {
  const d = new Date();
  const stamp = [d.getFullYear(),d.getMonth()+1,d.getDate(),d.getHours(),d.getMinutes(),d.getSeconds()].map((n,i)=>i ? String(n).padStart(2,'0') : String(n)).join('');
  return `${stamp}-${randomBytes(7).toString('hex').slice(0,7)}`;
}
export function safeTitle(value: string): string {return value.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').trim().slice(0,100) || 'Untitled';}
export function escape(value: unknown): string {return String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));}
export function replaceAssets(markdown: string, paths: Record<string,string>): string {
  return markdown.replace(/artifact-asset:([a-f0-9]{20})/g,(_,id)=>{
    if (!paths[id]) throw new Error(`Asset ${id} has not been uploaded`);
    return paths[id];
  });
}
export function shouldResume(status: string): boolean {return status === 'running';}
export function protectedContent(expected: string|undefined, actual: string): boolean {return !!expected && expected !== contentHash(actual);}
