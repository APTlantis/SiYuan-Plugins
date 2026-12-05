import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hash,protectedContent,replaceAssets,safeTitle,shouldResume} from '../src/core';
import {Publisher} from '../src/publisher';
import {defaults,type Api,type Asset,type Job} from '../src/types';

class FakeApi implements Api {
  docs=new Map<string,{id:string;content:string;attrs:Record<string,string>;children:string[]}>();
  rows:Record<string,string>={};uploads=0;failUpload=0;failCreate=false;keys:Array<{id:string;name:string;type:string}>=[];counter=0;
  byId(id:string){return [...this.docs.values()].find(d=>d.id===id)!;}
  async upload(a:Asset){this.uploads++;if(this.failUpload===this.uploads)throw new Error('Upload interrupted');return 'assets/'+a.name;}
  async post<T>(path:string,b:any):Promise<T> {
    let value:any=null;
    if(path.endsWith('lsNotebooks'))value={notebooks:[{id:'notebook',closed:false}]};
    else if(path.endsWith('getIDsByHPath'))value=this.docs.has(b.path)?[this.docs.get(b.path)!.id]:[];
    else if(path.endsWith('createDocWithMd')){const id='doc-'+(++this.counter);this.docs.set(b.path,{id,content:b.markdown,attrs:{},children:[]});if(this.failCreate){this.failCreate=false;throw new Error('Create response lost');}value=id;}
    else if(path.endsWith('getBlockKramdown'))value={kramdown:this.byId(b.id).content};
    else if(path.endsWith('getBlockAttrs'))value=this.byId(b.id).attrs;
    else if(path.endsWith('setBlockAttrs'))Object.assign(this.byId(b.id).attrs,b.attrs);
    else if(path.endsWith('getChildBlocks'))value=this.byId(b.id).children.map(id=>({id}));
    else if(path.endsWith('appendBlock')){this.byId(b.parentID).children.push(b.data.match(/data-node-id="([^"]+)"/)[1]);}
    else if(path.endsWith('renderAttributeView'))value={viewID:'view'};
    else if(path.endsWith('getAttributeViewKeysByAvID'))value=this.keys;
    else if(path.endsWith('addAttributeViewKey'))this.keys.push({id:b.keyID,name:b.keyName,type:b.keyType});
    else if(path.endsWith('getAttributeViewItemIDsByBoundIDs'))value=this.rows;
    else if(path.endsWith('addAttributeViewBlocks')){for(const src of b.srcs)this.rows[src.id]=src.itemID;}
    else if(path.endsWith('setAttributeViewBlockAttr')){}
    else throw new Error('Unexpected API '+path);
    return value as T;
  }
}
function job():Job {
  const settings={...structuredClone(defaults),notebook:'notebook'};
  return {id:'job',file:{path:'C:\\Résumé file.txt',name:'Résumé file.txt',size:20,format:'txt',family:'text',sha256:'a'.repeat(64),missing:[]},options:{ocr:true,transcribe:false,originalOnly:false},status:'running',stage:'',settings,
    result:{schema:1,sha256:'a'.repeat(64),title:'Résumé file',filename:'Résumé file.txt',sourcePath:'C:\\Résumé file.txt',format:'txt',family:'text',size:20,original:'artifact-asset:'+'b'.repeat(20),assets:[{id:'b'.repeat(20),path:'staged',name:'original.txt',label:'Original',sha256:'a'.repeat(64),size:20}],sections:[{key:'content',title:'Content',markdown:'Searchable text'}],metadata:{},warnings:[],status:'complete'}};
}
test('core asset paths and protected-content gate',()=>{
  assert.equal(replaceAssets('x artifact-asset:'+'a'.repeat(20),{['a'.repeat(20)]:'assets/a'}),'x assets/a');
  assert.throws(()=>replaceAssets('artifact-asset:'+'a'.repeat(20),{}));
  assert.equal(protectedContent(hash('old'),'edited'),true);assert.equal(shouldResume('running'),true);assert.equal(safeTitle('a/b'),'a_b');
  assert.equal(protectedContent(hash('old'),'old\n{: updated="20261012000100"}'),false);
});
test('retry creates one artifact, one bound row, and preserves annotations',async()=>{
  const api=new FakeApi(),j=job(),publisher=new Publisher(api,async()=>{});
  const id=await publisher.publish(j,j.settings,()=>{});
  api.byId(id).content+='\nUser annotations';
  const count=api.docs.size;
  await publisher.publish(j,j.settings,()=>{});
  assert.equal(api.docs.size,count);assert.equal(Object.keys(api.rows).length,1);assert.equal(api.uploads,1);
  assert.ok(api.byId(id).content.includes('User annotations'));
});
test('new visual overview includes the first slide image',async()=>{
  const api=new FakeApi(),j=job();j.result!.family='presentation';
  j.result!.assets.push({...j.result!.assets[0],id:'c'.repeat(20),name:'slide-00001.png'});
  const id=await new Publisher(api,async()=>{}).publish(j,j.settings,()=>{});
  assert.ok(api.byId(id).content.includes('![Slide 1](assets/slide-00001.png)'));
});
test('lost create response recovers deterministic document instead of duplicate',async()=>{
  const api=new FakeApi(),j=job(),publisher=new Publisher(api,async()=>{});api.failCreate=true;
  await assert.rejects(publisher.publish(j,j.settings,()=>{}),/lost/);
  await publisher.publish(j,j.settings,()=>{});
  assert.equal([...api.docs.keys()].filter(p=>p===j.publication!.rootPath).length,1);
});
test('edited generated document blocks retry; revision preserves it',async()=>{
  const api=new FakeApi(),j=job(),publisher=new Publisher(api,async()=>{});
  await publisher.publish(j,j.settings,()=>{});
  const generated=Object.entries(j.publication!.documents).find(([key])=>key.startsWith('content:'))![1];
  api.byId(generated.id!).content+='\nManual edit';
  await assert.rejects(publisher.publish(j,j.settings,()=>{}),/was edited/);
  j.revision='new';await publisher.publish(j,j.settings,()=>{});
  assert.ok(api.byId(generated.id!).content.includes('Manual edit'));assert.equal(Object.keys(api.rows).length,1);
});
test('interrupted upload resumes only missing asset',async()=>{
  const api=new FakeApi(),j=job();
  j.result!.assets.push({...j.result!.assets[0],id:'c'.repeat(20),name:'second.png'});
  api.failUpload=2;const publisher=new Publisher(api,async()=>{});
  await assert.rejects(publisher.publish(j,j.settings,()=>{}),/interrupted/);
  api.failUpload=0;await publisher.publish(j,j.settings,()=>{});
  assert.equal(api.uploads,3);
});
test('cancel publication retains checkpoint without catalog writes',async()=>{
  const api=new FakeApi(),j=job();
  await assert.rejects(new Publisher(api,async()=>{},()=>true).publish(j,j.settings,()=>{}),/cancelled/);
  assert.equal(api.uploads,0);assert.equal(Object.keys(api.rows).length,0);
});
