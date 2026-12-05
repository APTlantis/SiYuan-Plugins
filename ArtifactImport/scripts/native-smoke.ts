import {spawn} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,unlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createServer} from 'node:net';
import assert from 'node:assert/strict';
import {Publisher} from '../src/publisher';
import {defaults, type Api,type Asset,type Job,type Result} from '../src/types';

async function main(){
  const root=resolve('.test-artifacts/native');await mkdir(root,{recursive:true});
  const workspace=join(root,'workspace');await mkdir(workspace,{recursive:true});
  const profile=join(root,'profile');await mkdir(profile,{recursive:true});
  if(process.env.ARTIFACT_ALLOW_PROFILE_RESTORE!=='1')throw new Error('Native kernel writes the Windows user workspace registry even with an isolated workspace. Run with ARTIFACT_ALLOW_PROFILE_RESTORE=1 to snapshot and restore it.');
  const registry=join(process.env.USERPROFILE!,'.config','siyuan');
  const profileFiles=['workspace.json','port.json','kernel.log','cookie.key'];
  const backups=new Map<string,Buffer|undefined>();
  for(const name of profileFiles){try{backups.set(name,await readFile(join(registry,name)));}catch{backups.set(name,undefined);}}
  const kernel=process.env.ARTIFACT_TEST_KERNEL || 'C:/Users/Administrator/AppData/Local/Programs/SiYuan/resources/kernel/SiYuan-Kernel.exe';
  const port=await new Promise<number>(resolve=>{const s=createServer();s.listen(0,'127.0.0.1',()=>{const p=(s.address() as any).port;s.close(()=>resolve(p));});});
  const auth=randomBytes(24).toString('hex');
  let logs='';
  const launch=()=>{const processChild=spawn(kernel,['serve','--workspace',workspace,'--port',String(port),'--accessAuthCode',auth,'--lang','en'],{windowsHide:true,stdio:['ignore','pipe','pipe']});processChild.stdout.on('data',b=>logs+=b);processChild.stderr.on('data',b=>logs+=b);return processChild;};
  let child=launch();
  const base=`http://127.0.0.1:${port}`;let cookie='';
  const api:Api={
    async post<T>(path:string,body:unknown):Promise<T>{
      const response=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(body)});
      if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie')!.split(';')[0];
      if(!response.ok)throw new Error(`${path}: HTTP ${response.status}`);
      const r=await response.json() as any;if(r.code!==0)throw new Error(`${path}: ${r.msg}`);return r.data;
    },
    async upload(a:Asset){const form=new FormData();form.append('assetsDirPath','/assets/');form.append('file[]',new Blob([new Uint8Array(await readFile(a.path))]),a.sha256.slice(0,16)+'-'+a.name);const response=await fetch(base+'/api/asset/upload',{method:'POST',headers:{Cookie:cookie},body:form});const r=await response.json() as any;if(r.code!==0 || r.data.errFiles?.length)throw new Error('Native asset upload failed');return Object.values(r.data.succMap)[0] as string;}
  };
  try{
    let ready=false;
    for(let i=0;i<90;i++){
      try{const response=await fetch(base+'/api/system/loginAuth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({authCode:auth})});if(response.ok){cookie=response.headers.get('set-cookie')?.split(';')[0] || '';const r=await response.json() as any;if(r.code===0){ready=true;break;}}}catch{}
      if(child.exitCode!==null)throw new Error('Test kernel exited before readiness');
      await new Promise(r=>setTimeout(r,500));
    }
    if(!ready)throw new Error('Test kernel did not become ready');
    const notebook=await api.post<{notebook:{id:string}}>('/api/notebook/createNotebook',{name:'Artifact Import acceptance'});
    const settings={...structuredClone(defaults),notebook:notebook.notebook.id};
    const mediaRoot=resolve('.test-artifacts/real-media');
    const {readdir}=await import('node:fs/promises');
    const entries=await readdir(mediaRoot,{withFileTypes:true});
    const results:Result[]=[];
    for(const e of entries.filter(e=>e.isDirectory())){
      try{results.push(JSON.parse(await readFile(join(mediaRoot,e.name,'result.json'),'utf8')));}catch{}
    }
    assert.ok(results.length>=4,'Run real-media smoke first');
    const jobs:Job[]=[];
    const save=async()=>{await writeFile(join(root,'checkpoint.json'),JSON.stringify({settings,jobs},null,2));};
    const publisher=new Publisher(api,save);
    for(const result of results){
      const job:Job={id:randomBytes(6).toString('hex'),file:{path:result.sourcePath,name:result.filename,size:result.size,format:result.format,family:result.family,sha256:result.sha256,missing:[]},options:{ocr:true,transcribe:false,originalOnly:false},status:'running',stage:'',settings,result};
      jobs.push(job);console.log('Native publish',result.filename);
      await publisher.publish(job,settings,stage=>console.log(stage));job.status='complete';await save();
      const originalId=result.original.split(':')[1];
      const originalResponse=await fetch(base+'/'+job.publication!.uploads[originalId],{headers:{Cookie:cookie}});
      assert.equal(createHash('sha256').update(Buffer.from(await originalResponse.arrayBuffer())).digest('hex'),result.sha256);
    }
    const first=jobs[0],id=first.publication!.overview!.id!;
    await api.post('/api/block/appendBlock',{parentID:id,dataType:'markdown',data:'Acceptance annotation survives retry.'});
    const before=await api.post<Array<{id:string}>>('/api/query/sql',{stmt:"SELECT id FROM blocks WHERE type='d'"});
    await publisher.publish(first,settings,()=>{});
    const after=await api.post<Array<{id:string}>>('/api/query/sql',{stmt:"SELECT id FROM blocks WHERE type='d'"});assert.equal(before.length,after.length);
    assert.ok((await api.post<{kramdown:string}>('/api/block/getBlockKramdown',{id})).kramdown.includes('Acceptance annotation survives retry'));
    const columns=await api.post<any[]>('/api/av/getAttributeViewKeysByAvID',{avID:settings.catalog!.avId});assert.ok(columns.some(c=>c.name==='SHA-256'));
    const rows=await api.post<Record<string,string>>('/api/av/getAttributeViewItemIDsByBoundIDs',{avID:settings.catalog!.avId,blockIDs:jobs.map(j=>j.publication!.overview!.id!)});assert.equal(Object.keys(rows).length,jobs.length);
    const noteKey=columns.find(c=>c.name==='Notes');
    await api.post('/api/av/setAttributeViewBlockAttr',{avID:settings.catalog!.avId,keyID:noteKey.id,itemID:first.publication!.itemId,value:{type:'text',text:{content:'Catalog notes survive retry'}}});
    await publisher.publish(first,settings,()=>{});
    assert.ok(JSON.stringify(await api.post('/api/av/renderAttributeView',{id:settings.catalog!.avId,blockID:settings.catalog!.blockId})).includes('Catalog notes survive retry'));
    const generated=Object.entries(first.publication!.documents).find(([key])=>!key.startsWith('receipt:'))![1];
    await api.post('/api/block/appendBlock',{parentID:generated.id,dataType:'markdown',data:'Manual generated-content edit stays intact.'});
    await assert.rejects(publisher.publish(first,settings,()=>{}),/was edited/);
    first.revision='native-acceptance';await publisher.publish(first,settings,()=>{});
    assert.ok((await api.post<{kramdown:string}>('/api/block/getBlockKramdown',{id:generated.id})).kramdown.includes('Manual generated-content edit'));
    await save();
    const search=await api.post<any>('/api/search/fullTextSearchBlock',{query:'City',method:0,types:{document:true,heading:true,paragraph:true},paths:[],groupBy:0,page:1});
    await api.post('/api/system/exit',{force:true});
    await new Promise<void>(resolve=>{if(child.exitCode!==null)resolve();else{child.once('exit',()=>resolve());setTimeout(()=>resolve(),5000);}});
    child=launch();cookie='';
    let restarted=false;
    for(let i=0;i<90;i++){try{await api.post('/api/system/loginAuth',{authCode:auth});restarted=true;break;}catch{}await new Promise(r=>setTimeout(r,500));}
    assert.ok(restarted,'Kernel restart');
    const persisted=JSON.parse(await readFile(join(root,'checkpoint.json'),'utf8'));
    await publisher.publish(persisted.jobs[0],persisted.settings,()=>{});
    assert.ok((await api.post<{kramdown:string}>('/api/block/getBlockKramdown',{id})).kramdown.includes('Acceptance annotation survives retry'));
    const restartedRows=await api.post<Record<string,string>>('/api/av/getAttributeViewItemIDsByBoundIDs',{avID:settings.catalog!.avId,blockIDs:jobs.map(j=>j.publication!.overview!.id!)});assert.equal(Object.keys(restartedRows).length,jobs.length);
    await writeFile(join(root,'report.json'),JSON.stringify({version:await api.post('/api/system/version',{}),artifacts:jobs.map(j=>({filename:j.file.name,overviewId:j.publication!.overview!.id,sections:j.result!.sections.length})),catalog:settings.catalog,columns:columns.map(c=>c.name),boundRows:Object.keys(rows).length,retryNoDuplicateDocuments:true,annotationsPreserved:true,catalogNotesPreserved:true,generatedEditsProtected:true,revisionsPreserveEdits:true,originalDownloadHashesVerified:true,restartPersistenceVerified:true,searchResults:search.matchedBlockCount ?? search.blocks?.length},null,2));
    console.log('Native API acceptance passed');
    if(process.env.ARTIFACT_PREVIEW==='1'){
      const info={url:base,auth,overviewId:id,slideDoc:Object.entries(jobs[1].publication!.documents).find(([key])=>key.startsWith('slides-'))?.[1].id};
      await writeFile(join(root,'preview.json'),JSON.stringify(info));
      console.log('Isolated preview ready at '+base);
      for(let i=0;i<1200;i++){try{await readFile(join(root,'stop-preview'));break;}catch{}await new Promise(r=>setTimeout(r,500));}
    }
  }finally{
    await writeFile(join(root,'kernel.log'),logs.replaceAll(auth,'[test auth redacted]'));
    try{await api.post('/api/system/exit',{force:true});}catch{}
    child.kill();
    await new Promise<void>(resolve=>{if(child.exitCode!==null)resolve();else{child.once('exit',()=>resolve());setTimeout(()=>resolve(),5000);}});
    for(const [name,bytes] of backups){if(bytes)await writeFile(join(registry,name),bytes);else await unlink(join(registry,name)).catch(()=>{});}
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
