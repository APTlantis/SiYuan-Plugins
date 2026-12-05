import {fetchSyncPost} from 'siyuan';
import {readFile} from 'node:fs/promises';
import type {Api, Asset} from './types';
export class SiyuanApi implements Api {
  async post<T>(path:string,body:unknown):Promise<T> {
    const response=await fetchSyncPost(path,body) as {code:number;msg:string;data:T};
    if (response.code!==0) throw new Error(`${path}: ${response.msg || response.code}`);
    return response.data;
  }
  async upload(asset:Asset):Promise<string> {
    const bytes=await readFile(asset.path);
    const body=new FormData();
    body.append('assetsDirPath','/assets/');
    body.append('file[]',new Blob([new Uint8Array(bytes)]),asset.sha256.slice(0,16)+'-'+asset.name);
    const response=await fetch('/api/asset/upload',{method:'POST',body});
    if (!response.ok) throw new Error(`Asset upload HTTP ${response.status}`);
    const value=await response.json() as {code:number;msg:string;data:{succMap:Record<string,string>;errFiles:string[]}};
    if(value.code!==0 || value.data.errFiles?.length) throw new Error(`Asset upload failed: ${value.msg || value.data.errFiles.join(', ')}`);
    const path=Object.values(value.data.succMap)[0];
    if (!path?.startsWith('assets/')) throw new Error('Asset API returned no usable path');
    return path;
  }
}
