import {nodeId} from './core';
import type {Api, Job, Settings} from './types';
const fields: Record<string,string> = {'Format':'text','Original Filename':'text','Source Path':'text','Size':'number','SHA-256':'text','Import Date':'date','Extraction Status':'text','Warnings':'text','Tags':'text','Notes':'text'};
export class Catalog {
  constructor(private api:Api, private save:()=>Promise<void>) {}
  async ensure(settings:Settings):Promise<NonNullable<Settings['catalog']>> {
    if (!settings.catalog) {
      const path='/Artifacts Catalog';
      const ids=await this.api.post<string[]>('/api/filetree/getIDsByHPath',{notebook:settings.notebook,path}) || [];
      let docId=ids[0];
      if (docId) {
        const attrs=await this.api.post<Record<string,string>>('/api/attr/getBlockAttrs',{id:docId});
        if (attrs['custom-artifact-import-catalog']!=='1') throw new Error('An unrelated Artifacts Catalog document exists. Rename it or choose another notebook.');
        if(attrs['custom-artifact-import-av-id'] && attrs['custom-artifact-import-av-block']) {
          settings.catalog={docId,avId:attrs['custom-artifact-import-av-id'],blockId:attrs['custom-artifact-import-av-block'],viewId:''};
        }
      } else {
        docId=await this.api.post<string>('/api/filetree/createDocWithMd',{notebook:settings.notebook,path,markdown:'# Artifacts\n\nArtifact Import catalog.'});
        await this.api.post('/api/attr/setBlockAttrs',{id:docId,attrs:{'custom-artifact-import-catalog':'1'}});
      }
      // Persist identity before inserting the AV block so an interrupted setup reuses it.
      settings.catalog ??= {docId,avId:nodeId(),blockId:nodeId(),viewId:''};
      await this.save();
    }
    const catalog=settings.catalog;
    await this.api.post('/api/attr/setBlockAttrs',{id:catalog.docId,attrs:{'custom-artifact-import-av-id':catalog.avId,'custom-artifact-import-av-block':catalog.blockId}});
    const blocks=await this.api.post<Array<{id:string;type:string}>>('/api/block/getChildBlocks',{id:catalog.docId});
    if (!blocks.some(b=>b.id===catalog.blockId)) {
      await this.api.post('/api/block/appendBlock',{parentID:catalog.docId,dataType:'dom',data:`<div data-node-id="${catalog.blockId}" data-type="NodeAttributeView" data-av-id="${catalog.avId}"></div>`});
    }
    let rendered=await this.api.post<any>('/api/av/renderAttributeView',{id:catalog.avId,blockID:catalog.blockId});
    catalog.viewId=rendered.viewID;
    const keys=await this.keys(catalog.avId);
    for(const [keyName,keyType] of Object.entries(fields)) {
      if (keys.some(k=>k.name===keyName)) continue;
      await this.api.post('/api/av/addAttributeViewKey',{avID:catalog.avId,blockID:catalog.blockId,keyID:nodeId(),keyName,keyType,keyIcon:'',previousKeyID:''});
    }
    await this.save();
    return catalog;
  }
  async keys(avId:string):Promise<Array<{id:string;name:string;type:string}>> {
    return this.api.post('/api/av/getAttributeViewKeysByAvID',{avID:avId});
  }
  async register(job:Job,settings:Settings):Promise<void> {
    const c=await this.ensure(settings), p=job.publication!, r=job.result!;
    const bound=await this.api.post<Record<string,string>>('/api/av/getAttributeViewItemIDsByBoundIDs',{avID:c.avId,blockIDs:[p.overview!.id!]});
    if (bound[p.overview!.id!]) p.itemId=bound[p.overview!.id!];
    if (!p.itemId) {p.itemId=nodeId(); await this.save();}
    if (!bound[p.overview!.id!]) {
      await this.api.post('/api/av/addAttributeViewBlocks',{avID:c.avId,blockID:c.blockId,viewID:c.viewId,groupID:'',previousID:'',srcs:[{id:p.overview!.id!,itemID:p.itemId,isDetached:false,content:r.title}],ignoreDefaultFill:false});
    }
    const values:Record<string,string|number>={'Format':r.format,'Original Filename':r.filename,'Source Path':r.sourcePath,'Size':r.size,'SHA-256':r.sha256,'Import Date':job.started ?? Date.now(),'Extraction Status':r.status,'Warnings':r.warnings.join('\n')};
    const keys=await this.keys(c.avId);
    for (const [name,raw] of Object.entries(values)) {
      const key=keys.find(k=>k.name===name);
      if (!key) throw new Error(`Catalog is missing ${name}`);
      const value=key.type==='number' ? {type:'number',number:{content:raw,isNotEmpty:true}} : key.type==='date' ? {type:'date',date:{content:raw,isNotEmpty:true}} : {type:'text',text:{content:String(raw)}};
      await this.api.post('/api/av/setAttributeViewBlockAttr',{avID:c.avId,keyID:key.id,itemID:p.itemId,value});
    }
    // Tags and Notes are user-owned; never replace them during retry.
    await this.save();
  }
}
