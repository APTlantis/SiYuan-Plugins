import {hash,contentHash,nodeId,protectedContent,replaceAssets,safeTitle} from './core';
import {Catalog} from './catalog';
import {validateDestination} from './destination';
import type {Api,DocumentState,Job,Settings} from './types';
export class Publisher {
  constructor(private api:Api,private save:()=>Promise<void>,private cancelled:()=>boolean=()=>false) {}
  check():void {if(this.cancelled()) throw new Error('Import cancelled. Completed stages are retained for retry.');}
  async markdown(id:string):Promise<string> {return (await this.api.post<{kramdown:string}>('/api/block/getBlockKramdown',{id})).kramdown;}
  async document(job:Job,state:DocumentState,content:string):Promise<string> {
    this.check();
    if (state.id) {
      const actual=await this.markdown(state.id);
      if (protectedContent(state.canonicalHash,actual)) throw new Error('Generated content was edited. Choose New extraction revision to preserve those edits.');
      return state.id;
    }
    const ids=await this.api.post<string[]>('/api/filetree/getIDsByHPath',{notebook:job.publication!.notebook,path:state.path}) || [];
    if(ids[0]) {
      const existing=await this.markdown(ids[0]);
      if (!state.attempted || !existing.includes('Artifact import identity: '+job.file.sha256)) throw new Error(`Document collision at ${state.path}; existing content has been preserved.`);
      state.id=ids[0];
    } else {
      state.attempted=true; await this.save();
      state.id=await this.api.post<string>('/api/filetree/createDocWithMd',{notebook:job.publication!.notebook,path:state.path,markdown:content});
    }
    await this.save();
    await this.api.post('/api/attr/setBlockAttrs',{id:state.id,attrs:{'custom-artifact-import-sha256':job.file.sha256,'custom-artifact-import-generated':'1'}});
    state.canonicalHash=contentHash(await this.markdown(state.id!));
    await this.save();
    return state.id!;
  }
  async publish(job:Job,settings:Settings,progress:(text:string)=>void):Promise<string> {
    const r=job.result!;
    if (!settings.notebook) throw new Error('Choose a destination notebook in Configure Artifact Import.');
    await validateDestination(this.api,job);
    if (!job.publication) {
      let parent='';
      if(settings.parentId) {
        const info=await this.api.post<{box:string;hPath:string;path:string}>('/api/block/getBlockInfo',{id:settings.parentId});
        if(info.box!==settings.notebook) throw new Error('Parent document belongs to a different notebook.');
        parent=await this.api.post<string>('/api/filetree/getHPathByID',{id:settings.parentId});
      }
      job.publication={notebook:settings.notebook,rootPath:`${parent}/${safeTitle(r.title)}-${r.sha256.slice(0,12)}`,uploads:{},documents:{},receipts:{}};
      await this.save();
    }
    const p=job.publication;
    for (const asset of r.assets) {
      this.check();
      if(p.uploads[asset.id]) continue;
      progress('Uploading '+asset.label);
      p.uploads[asset.id]=await this.api.upload(asset);
      await this.save();
    }
    if (!p.overview) {
      const original=replaceAssets(r.original,p.uploads);
      const preview=r.assets.find(a=>/^(slide|page)-00001\.png$/.test(a.name));
      const visual=preview?`\n\n## Visual preview\n\n![${r.family==='presentation'?'Slide':'Page'} 1](${p.uploads[preview.id]})`:'';
      const content=`# ${safeTitle(r.title)}\n\n[Original: ${safeTitle(r.filename)}](${original})\n\nArtifact import identity: ${r.sha256}\n\nFormat: ${r.format} · Size: ${r.size} bytes\n\nSource: ${r.sourcePath}${visual}\n\n## Your annotations\n\nWrite your notes here. Extraction revisions appear below; your notes are never replaced.\n`;
      p.overview={path:p.rootPath,inputHash:hash(content)};
      await this.save();
      await this.document(job,p.overview,content);
    } else if(!p.overview.id) {
      // Recover the overview after a interrupted create response without recreating annotations.
      const content=`# ${safeTitle(r.title)}\n\n[Original](${replaceAssets(r.original,p.uploads)})\n\nArtifact import identity: ${r.sha256}\n\n## Your annotations\n`;
      await this.document(job,p.overview,content);
    }
    // Overview is user-owned after creation; do not compare or rewrite it on retry.
    const links:string[]=[];
    for (let i=0;i<r.sections.length;i++) {
      this.check();
      const s=r.sections[i], content=`# ${safeTitle(s.title)}\n\nArtifact import identity: ${r.sha256}\n\n[Artifact overview](siyuan://blocks/${p.overview.id})\n\n${replaceAssets(s.markdown,p.uploads)}`;
      const inputHash=hash(content), key=s.key+':'+inputHash+':'+(job.revision || 'initial');
      let state=p.documents[key];
      if(!state) {
        state={path:`${p.rootPath}/${String(i+1).padStart(3,'0')} ${safeTitle(s.title)} ${inputHash.slice(0,8)}${job.revision ? ' revision '+job.revision : ''}`,inputHash};
        p.documents[key]=state; await this.save();
      }
      progress('Creating '+s.title);
      const id=await this.document(job,state,content);
      links.push(`- [${safeTitle(s.title)}](siyuan://blocks/${id})`);
    }
    const receiptContent=`# Extraction ${job.revision || 'initial'}\n\nArtifact import identity: ${r.sha256}\n\nStatus: ${r.status}\n\n${r.warnings.map(w=>'- '+w).join('\n')}\n\n## Contents\n\n${links.join('\n')}\n\n## Metadata\n\n\`\`\`json\n${JSON.stringify(r.metadata,null,2)}\n\`\`\`\n`;
    const receiptKey='receipt:'+hash(receiptContent), receiptState=p.documents[receiptKey] ?? {path:`${p.rootPath}/Extraction ${hash(receiptContent).slice(0,10)}`,inputHash:hash(receiptContent)};
    p.documents[receiptKey]=receiptState; await this.save();
    const receiptId=await this.document(job,receiptState,receiptContent);
    if(!p.receipts[receiptKey]) {p.receipts[receiptKey]=nodeId(); await this.save();}
    const receiptBlockId=p.receipts[receiptKey];
    const children=await this.api.post<Array<{id:string}>>('/api/block/getChildBlocks',{id:p.overview.id});
    if(!children.some(c=>c.id===receiptBlockId)) {
      await this.api.post('/api/block/appendBlock',{parentID:p.overview.id,dataType:'dom',data:`<div data-node-id="${receiptBlockId}" data-type="NodeParagraph">[Extraction contents (${r.status})](siyuan://blocks/${receiptId})</div>`});
    }
    this.check(); progress('Registering artifact catalog');
    await new Catalog(this.api,this.save).register(job,settings);
    await this.api.post('/api/attr/setBlockAttrs',{id:p.overview.id,attrs:{'custom-artifact-import-sha256':r.sha256,'custom-artifact-import-status':r.status,'custom-artifact-import-original':replaceAssets(r.original,p.uploads)}});
    await this.save();
    return p.overview.id!;
  }
}
