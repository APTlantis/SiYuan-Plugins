import {Dialog,Plugin,openTab,showMessage} from 'siyuan';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {escape,nodeId,shouldResume,normalizeSettings} from './core';
import {SiyuanApi} from './api';
import {Publisher} from './publisher';
import {validateDestination} from './destination';
import {Worker} from './worker';
import {defaults,type Job,type Options,type Result,type Settings,type SourceFile,type Store} from './types';

export default class ArtifactImport extends Plugin {
  private settings:Settings=structuredClone(defaults);
  private store:Store={schema:1,jobs:[],artifacts:{}};
  private worker=new Worker();
  private api=new SiyuanApi();
  private dialog?:Dialog;
  private processing=false;
  private cancelled=false;
  private renderQueue?:()=>void;
  private saveChain=Promise.resolve();
  private get root():string {
    const workspace=(window as any).siyuan?.config?.system?.workspaceDir;
    if(!workspace) throw new Error('SiYuan workspace path is unavailable');
    return join(workspace,'data','plugins',this.name);
  }
  private stage(job:Job):string {return join(this.root,'.staging',job.file.sha256,job.id,job.revision || 'initial');}
  async onload():Promise<void> {
    this.settings=normalizeSettings({...defaults,...await this.loadData('settings.json')});
    this.store=await this.loadData('queue.json') || this.store;
    for(const job of this.store.jobs) {
      if(job.settings)job.settings=normalizeSettings(job.settings);
      if(shouldResume(job.status)) {job.status='failed';job.message='Interrupted by restart; Retry resumes completed stages.';}
    }
    await this.save();
    this.addCommand({langKey:'importArtifacts',callback:()=>this.guarded(()=>this.openImport())});
    this.addCommand({langKey:'importSingle',callback:()=>this.guarded(()=>this.openImport(true))});
    this.addCommand({langKey:'importQueue',callback:()=>this.openQueue()});
    this.addCommand({langKey:'configure',callback:()=>this.guarded(()=>this.configure())});
    this.addTopBar({icon:'iconUpload',title:'Import Artifacts',position:'right',callback:()=>this.guarded(()=>this.openImport())});
    document.addEventListener('click',this.timestampClick,true);
  }
  onunload():void {this.cancelled=true;this.worker.cancel();this.dialog?.destroy();document.removeEventListener('click',this.timestampClick,true);}
  private save():Promise<void> {
    const settings=structuredClone(this.settings),store=structuredClone(this.store);
    this.saveChain=this.saveChain.catch(()=>{}).then(async()=>{await this.saveData('settings.json',settings);await this.saveData('queue.json',store);});
    return this.saveChain;
  }
  private async guarded(action:()=>Promise<void>):Promise<void> {try{await action();}catch(e){showMessage(String(e),8000,'error');}}
  private shell(title:string,content:string):HTMLElement {
    this.dialog?.destroy();this.renderQueue=undefined;
    this.dialog=new Dialog({title,content:`<div class="artifact-import">${content}</div>`,width:'900px',destroyCallback:()=>{this.renderQueue=undefined;}});
    return this.dialog.element.querySelector('.artifact-import') as HTMLElement;
  }
  private filePath(file:File):string {
    const legacy=(file as any).path;
    if(legacy) return legacy;
    try{return require('electron').webUtils.getPathForFile(file);}catch{throw new Error('This SiYuan build cannot expose dropped file paths. Enter a file or folder path instead.');}
  }
  private async configure():Promise<void> {
    if(this.processing) throw new Error('Pause the queue before changing configuration.');
    const notebooks=await this.api.post<{notebooks:Array<{id:string;name:string;closed:boolean}>}>('/api/notebook/lsNotebooks',{});
    const fields:[string,string,string][]=[['python','Python executable','Plugin-local .venv\\Scripts\\python.exe when blank'],['parentId','Parent document ID (optional)','Blank creates artifact documents at notebook root'],['ocrLanguage','Tesseract language','eng; multiple languages: eng+spa'],['modelPath','Local speech model folder','Explicitly downloaded multilingual small model'],['speechLanguage','Speech language (optional)','Blank detects language locally'],...['pandoc','tesseract','soffice','ffmpeg','ffprobe'].map(n=>['tool:'+n,n+' executable','Auto-detect when blank'] as [string,string,string])];
    const form=this.shell('Configure Artifact Import',`<p>Local processing. Tool and model setup is explicit; importing never downloads a model.</p><label>Destination notebook<select name="notebook">${notebooks.notebooks.filter(n=>!n.closed).map(n=>`<option value="${escape(n.id)}" ${n.id===this.settings.notebook?'selected':''}>${escape(n.name)}</option>`).join('')}</select></label>${fields.map(([key,label,hint])=>`<label>${escape(label)}<input name="${escape(key)}" value="${escape(key.startsWith('tool:')?this.settings.tools[key.slice(5)] || '':(this.settings as any)[key])}" placeholder="${escape(hint)}"></label>`).join('')}<div class="ai-actions"><button data-save>Save</button><button data-probe>Check dependencies</button></div><pre data-probe-result></pre>`);
    const read=():Settings=>{
      const next=structuredClone(this.settings);
      for(const [key] of fields){const val=(form.querySelector(`[name="${key}"]`) as HTMLInputElement).value.trim();if(key.startsWith('tool:'))next.tools[key.slice(5)]=val;else (next as any)[key]=val;}
      next.notebook=(form.querySelector('[name="notebook"]') as HTMLSelectElement).value;
      if(next.notebook!==this.settings.notebook) delete next.catalog;
      return normalizeSettings(next);
    };
    form.querySelector('[data-save]')!.addEventListener('click',()=>this.guarded(async()=>{this.settings=read();if(!this.settings.notebook)throw new Error('Choose an open notebook.');await this.save();showMessage('Artifact Import configuration saved');this.dialog?.destroy();}));
    form.querySelector('[data-probe]')!.addEventListener('click',()=>this.guarded(async()=>{
      const result=await this.worker.request(this.root,read(),{id:nodeId(),action:'probe'});
      form.querySelector('[data-probe-result]')!.textContent=JSON.stringify(result,null,2);
    }));
    const setup=document.createElement('button');setup.textContent='Set up PDF / Office worker';
    form.querySelector('.ai-actions')!.append(setup);
    setup.addEventListener('click',()=>this.guarded(async()=>{
      setup.disabled=true;
      const output=form.querySelector('[data-probe-result]')!;
      output.textContent='Creating a plugin-local Python environment and downloading pinned core dependencies. No speech model is downloaded.';
      try {
        const next=read();
        next.python=await this.worker.setup(this.root,next,text=>{output.textContent=text;});
        this.settings=next;await this.save();
        (form.querySelector('[name="python"]') as HTMLInputElement).value=next.python;
        output.textContent=JSON.stringify(await this.worker.request(this.root,next,{id:nodeId(),action:'probe'}),null,2);
        showMessage('PDF / Office worker is ready. Retry the failed import from the queue.');
      } finally {setup.disabled=false;}
    }));
  }
  private async openImport(allowNotebookSelect?:boolean):Promise<void> {
    if(this.processing) {this.openQueue();return;}
    const notebooks=await this.api.post<{notebooks:Array<{id:string;name:string;closed:boolean}>}>('/api/notebook/lsNotebooks',{});
    const openNotebooks=notebooks.notebooks.filter(n=>!n.closed);
    if(!openNotebooks.length) throw new Error('No open notebooks available. Open a notebook before importing.');
    
    const useNotebookSelect=allowNotebookSelect || !this.settings.notebook;
    let selectedNotebook=this.settings.notebook;
    if(useNotebookSelect && !selectedNotebook && openNotebooks.length) {
      selectedNotebook=openNotebooks[0].id;
    }
    
    const notebookSelectHTML=useNotebookSelect ? `<label>Destination notebook<select data-notebook>${openNotebooks.map(n=>`<option value="${escape(n.id)}" ${n.id===selectedNotebook?'selected':''}>${escape(n.name)}</option>`).join('')}</select></label>` : '';
    const parentSelectHTML=useNotebookSelect ? `<label>Parent page (optional)<select data-parent><option value="">Notebook root</option></select></label>` : '';
    
    const form=this.shell('Import Artifacts',`<p>Select or drop files, or enter a file/folder path. Folder scans are recursive and reviewed before import.</p>${notebookSelectHTML}${parentSelectHTML}<div class="ai-drop" tabindex="0">Drop files here <input type="file" multiple aria-label="Choose artifact files"></div><label>File or folder path<input data-path placeholder="E:\\MEDIA\\PDF"></label><button data-scan>Scan path</button><p data-status></p><div data-review></div><div class="ai-actions"><button data-import disabled>Import selected</button><button data-queue>View queue</button></div>`);
    
    if(useNotebookSelect) {
      const notebookSelect=form.querySelector('[data-notebook]') as HTMLSelectElement;
      const parentSelect=form.querySelector('[data-parent]') as HTMLSelectElement;
      
      const updateParentSelect=async()=>{
        const notebookId=notebookSelect.value;
        parentSelect.innerHTML='<option value="">Notebook root</option>';
        try {
          const blocks=await this.api.post<Array<{id:string;type:string;name?:string;content?:string}>>('/api/block/getBlockByNotebook',{notebook:notebookId,type:'doc'});
          for(const block of blocks) {
            const name=block.name || block.content?.replace(/^#+\s*/,'').trim() || block.id;
            const option=document.createElement('option');
            option.value=block.id;
            option.textContent=escape(name);
            parentSelect.appendChild(option);
          }
        } catch(e) {
          console.warn('Could not load pages:',e);
        }
      };
      
      notebookSelect.addEventListener('change',updateParentSelect);
      await updateParentSelect();
    }
    
    let files:SourceFile[]=[];
    const scan=async(paths:string[])=>{
      form.querySelector('[data-status]')!.textContent='Scanning and hashing selected files...';
      const result=await this.worker.request<{files:SourceFile[];errors:string[]}>(this.root,this.settings,{id:nodeId(),action:'discover',paths});
      files=result.files;
      form.querySelector('[data-status]')!.textContent=`${files.length} files. ${result.errors.join('; ')}`;
      form.querySelector('[data-review]')!.innerHTML=`<table><thead><tr><th>Import</th><th>File / capability</th><th>Options</th></tr></thead><tbody>${files.map((f,i)=>`<tr><td><input type="checkbox" data-selected="${i}" checked aria-label="Import ${escape(f.name)}"></td><td><strong>${escape(f.name)}</strong><br>${escape(f.format)} · ${(f.size/1048576).toFixed(1)} MB · ${this.store.artifacts[f.sha256]?'Duplicate: opens existing artifact':'New artifact'}<br><small>${escape(f.missing.join('; ') || 'Conversion available')}</small></td><td><label><input type="checkbox" data-ocr="${i}" checked> OCR</label><label><input type="checkbox" data-speech="${i}"> Transcribe</label><label><input type="checkbox" data-original="${i}"> Original only</label></td></tr>`).join('')}</tbody></table>`;
      (form.querySelector('[data-import]') as HTMLButtonElement).disabled=!files.length;
    };
    form.querySelector('[data-scan]')!.addEventListener('click',()=>this.guarded(()=>scan([(form.querySelector('[data-path]') as HTMLInputElement).value.trim().replace(/^"|\"$/g,'')])));
    form.querySelector('input[type=file]')!.addEventListener('change',e=>this.guarded(()=>scan(Array.from((e.target as HTMLInputElement).files || []).map(f=>this.filePath(f)))));
    const drop=form.querySelector('.ai-drop')!;
    drop.addEventListener('dragover',e=>{e.preventDefault();});
    drop.addEventListener('drop',(event)=>{event.preventDefault();this.guarded(()=>scan(Array.from((event as DragEvent).dataTransfer?.files || []).map(f=>this.filePath(f))));});
    form.querySelector('[data-queue]')!.addEventListener('click',()=>this.openQueue());
    form.querySelector('[data-import]')!.addEventListener('click',()=>this.guarded(async()=>{
      const notebookId=useNotebookSelect ? (form.querySelector('[data-notebook]') as HTMLSelectElement).value : this.settings.notebook;
      const parentId=useNotebookSelect ? (form.querySelector('[data-parent]') as HTMLSelectElement).value : this.settings.parentId;
      
      if(!notebookId) throw new Error('Please select a destination notebook.');
      
      for(let i=0;i<files.length;i++) {
        if(!(form.querySelector(`[data-selected="${i}"]`) as HTMLInputElement).checked) continue;
        const f=files[i],existing=this.store.artifacts[f.sha256];
        const options:Options={ocr:(form.querySelector(`[data-ocr="${i}"]`) as HTMLInputElement).checked,transcribe:(form.querySelector(`[data-speech="${i}"]`) as HTMLInputElement).checked,originalOnly:(form.querySelector(`[data-original="${i}"]`) as HTMLInputElement).checked};
        if(!options.originalOnly && ['pdf','presentation','document'].includes(f.family) && f.missing.length)throw new Error(`${f.name}: ${f.missing.join('; ')}. Configure Artifact Import → Set up PDF / Office worker, then check the LibreOffice path and rescan. Original only is available explicitly.`);
        if(existing) {openTab({app:this.app,doc:{id:existing}});continue;}
        if(this.store.jobs.some(j=>j.file.sha256===f.sha256 && j.status!=='complete')) continue;
        if(f.family==='unsupported' && !options.originalOnly) throw new Error(`${f.name}: select Original only for unsupported formats.`);
        const jobSettings=structuredClone(this.settings);
        jobSettings.notebook=notebookId;
        jobSettings.parentId=parentId;
        this.store.jobs.push({id:nodeId(),file:f,options,status:'queued',stage:'Waiting',settings:jobSettings});
      }
      await this.save();this.openQueue();await this.runQueue();
    }));
  }
  private openQueue():void {
    const form=this.shell('Artifact Import Queue',`<div class="ai-actions"><button data-start>Start / resume queue</button><button data-cancel>Pause / cancel current</button><button data-add>Add files</button></div><div data-jobs></div>`);
    this.renderQueue=()=>{
      form.querySelector('[data-jobs]')!.innerHTML=this.store.jobs.length ? this.store.jobs.map(j=>`<article><strong>${escape(j.file.name)}</strong> · ${escape(j.status)}<p>${escape(j.stage)} ${j.status==='running' && j.started ? '· '+Math.floor((Date.now()-j.started)/1000)+'s elapsed':''}</p><small>${escape(j.message || '')}</small><div class="ai-actions">${j.publication?.overview?.id?`<button data-open="${j.id}">Open artifact</button>`:''}${j.status!=='running'?`<button data-retry="${j.id}">Retry missing stages</button><button data-revision="${j.id}">New extraction revision</button>`:''}${['video','audio'].includes(j.file.family) && j.status!=='running'?`<button data-speech-job="${j.id}">Generate transcript</button>`:''}</div></article>`).join(''):'<p>No imports queued.</p>';
    };
    this.renderQueue();
    const timer=setInterval(()=>{if(form.isConnected)this.renderQueue?.();else clearInterval(timer);},1000);
    form.querySelector('[data-start]')!.addEventListener('click',()=>this.guarded(()=>this.runQueue()));
    form.querySelector('[data-cancel]')!.addEventListener('click',()=>{this.cancelled=true;this.worker.cancel();});
    form.querySelector('[data-add]')!.addEventListener('click',()=>this.guarded(()=>this.openImport()));
    form.addEventListener('click',event=>this.guarded(async()=>{
      const button=(event.target as HTMLElement).closest('button');if(!button)return;
      const id=button.dataset.open || button.dataset.retry || button.dataset.revision || button.dataset.speechJob;
      const job=this.store.jobs.find(j=>j.id===id);if(!job)return;
      if(button.dataset.open){openTab({app:this.app,doc:{id:job.publication!.overview!.id!}});return;}
      if(this.processing) throw new Error('Pause the queue before changing a job.');
      if(button.dataset.revision || button.dataset.speechJob){job.revision=String(Date.now());job.reconvert=true;}
      if(button.dataset.speechJob){job.options.transcribe=true;job.options.originalOnly=false;}
      if(job.result?.status==='partial')job.reconvert=true;
      job.settings={...structuredClone(this.settings),notebook:job.settings.notebook,parentId:job.settings.parentId};
      job.status='queued';job.message='';await this.save();this.renderQueue?.();await this.runQueue();
    }));
  }
  private async runQueue():Promise<void> {
    if(this.processing)return;
    this.processing=true;this.cancelled=false;
    try {
      for(const job of this.store.jobs.filter(j=>j.status==='queued')) {
        if(this.cancelled)break;
        job.status='running';job.started=Date.now();job.stage='Converting';job.message='';await this.save();
        try {
          await validateDestination(this.api,job);
          const missingVisuals=job.file.family==='presentation' && !job.options.originalOnly && !job.result?.sections.some(s=>s.key.startsWith('slides-'));
          if(!job.result || job.reconvert || missingVisuals || job.result.assets.some(a=>!existsSync(a.path))) {
            job.result=await this.worker.request<Result>(this.root,job.settings,{id:job.id,action:'convert',path:job.file.path,sha256:job.file.sha256,stage:this.stage(job),options:job.options},event=>{job.stage=`${event.stage}: ${event.current}/${event.total}`;this.renderQueue?.();});
            job.reconvert=false;await this.save();
          }
          if(this.cancelled)throw new Error('Cancelled');
          if(this.settings.catalog && job.settings.notebook===this.settings.notebook)job.settings.catalog=this.settings.catalog;
          const publisher=new Publisher(this.api,()=>this.save(),()=>this.cancelled);
          const overview=await publisher.publish(job,job.settings,text=>{job.stage=text;this.renderQueue?.();});
          if(job.settings.notebook===this.settings.notebook)this.settings.catalog=job.settings.catalog;
          job.status='complete';job.stage=job.result.status==='partial'?'Imported with warnings':'Imported';job.message=job.result.warnings.join('; ');
          this.store.artifacts[job.file.sha256]=overview;
        } catch(error) {job.status=this.cancelled?'cancelled':'failed';job.message=String(error);job.stage='Stopped; completed stages retained';}
        await this.save();this.renderQueue?.();
      }
    } finally {this.processing=false;this.renderQueue?.();}
  }
  private timestampClick=(event:MouseEvent)=>{
    const a=(event.target as HTMLElement).closest('a');
    const href=a?.getAttribute('href') || '';
    const match=href.match(/^(assets\/[^#]+)#t=(\d+(?:\.\d+)?)$/);
    if(!match)return;
    const imported=this.store.jobs.some(j=>Object.values(j.publication?.uploads || {}).includes(match[1]));
    if(!imported)return;
    event.preventDefault();event.stopImmediatePropagation();
    const form=this.shell('Artifact playback',`<video controls src="${escape(match[1])}" style="width:100%;max-height:65vh"></video>`);
    const player=form.querySelector('video')!;
    player.addEventListener('loadedmetadata',()=>{player.currentTime=Number(match[2]);player.play().catch(()=>{});},{once:true});
  };
}
