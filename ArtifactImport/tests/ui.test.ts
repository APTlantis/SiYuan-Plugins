import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const requireHost=createRequire(__filename);
const {JSDOM}=requireHost('jsdom');

function harness(seed:Record<string,any>={}) {
  const dom=new JSDOM('<html><body></body></html>',{url:'http://127.0.0.1/'});
  const window=dom.window;window.siyuan={config:{system:{workspaceDir:'D:/test-workspace'}}};
  const commands:any[]=[];const tabs:any[]=[];const messages:any[]=[];
  class Plugin {
    name='artifact-import';app={};i18n={};
    async loadData(name:string){return seed[name];}
    async saveData(name:string,value:any){seed[name]=structuredClone(value);}
    addCommand(command:any){commands.push(command);}
    addTopBar(_:any){}
  }
  class Dialog {
    element:HTMLElement;
    constructor(options:any){this.element=window.document.createElement('div');this.element.innerHTML=options.content;window.document.body.append(this.element);}
    destroy(){this.element.remove();}
  }
  const module={exports:{} as any};
  const context={module,exports:module.exports,window,document:window.document,process,structuredClone,console,Buffer,Blob,FormData,fetch,
    setTimeout,clearTimeout,setInterval:()=>0,clearInterval:()=>{},
    require:(name:string)=>name==='siyuan'?{Plugin,Dialog,openTab:(t:any)=>tabs.push(t),showMessage:(...m:any[])=>messages.push(m),fetchSyncPost:async()=>({code:0,data:{notebooks:[{id:'book',name:'Acceptance',closed:false}]}})}:requireHost(name)};
  vm.runInNewContext(readFileSync('dist/index.js','utf8'),context);
  const plugin=new module.exports.default();
  return {plugin,window,commands,tabs,messages,seed};
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,30));
test('packaged plugin registers all commands and recovers interrupted queue',async()=>{
  const h=harness({'queue.json':{schema:1,jobs:[{id:'pending',status:'running'}],artifacts:{}}});
  await h.plugin.onload();
  assert.deepEqual(h.commands.map(c=>c.langKey),['importArtifacts','importSingle','importQueue','configure']);
  assert.equal(h.seed['queue.json'].jobs[0].status,'failed');
  h.plugin.onunload();
});
test('configuration saves destination and explicit tool paths',async()=>{
  const h=harness();await h.plugin.onload();await h.plugin.configure();
  h.window.document.querySelector('[name="tool:tesseract"]').value='"C:/OCR/tesseract.exe"';
  h.window.document.querySelector('[data-save]').click();await tick();
  assert.equal(h.seed['settings.json'].notebook,'book');assert.equal(h.seed['settings.json'].tools.tesseract,'C:/OCR/tesseract.exe');
  h.plugin.onunload();
});
test('saved quoted Python paths are repaired on load',async()=>{
  const h=harness({'settings.json':{python:'"C:/Python/python.exe"',tools:{soffice:'"C:/Program Files/LibreOffice/soffice.com"'}}});
  await h.plugin.onload();
  assert.equal(h.seed['settings.json'].python,'C:/Python/python.exe');
  assert.equal(h.seed['settings.json'].tools.soffice,'C:/Program Files/LibreOffice/soffice.com');
  h.plugin.onunload();
});
test('explicit core setup saves the plugin-local Python path',async()=>{
  const h=harness();await h.plugin.onload();
  let setups=0;
  h.plugin.worker={cancel(){},async setup(_root:any,_settings:any,progress:any){setups++;progress('Installed core');return 'D:/test-workspace/data/plugins/artifact-import/.venv/Scripts/python.exe';},async request(){return {modules:{pypdfium2:true}};}};
  await h.plugin.configure();
  (Array.from(h.window.document.querySelectorAll('button')).find((b:any)=>b.textContent==='Set up PDF / Office worker') as HTMLButtonElement).click();await tick();
  assert.equal(setups,1);assert.ok(h.seed['settings.json'].python.endsWith('.venv/Scripts/python.exe'));
  h.plugin.onunload();
});
test('missing presentation rendering capability blocks queue submission',async()=>{
  const h=harness({'settings.json':{notebook:'book'}});await h.plugin.onload();
  h.plugin.worker={cancel(){},async request(){return {files:[{path:'D:/file.pptx',name:'file.pptx',format:'pptx',family:'presentation',size:40,sha256:'b'.repeat(64),missing:['PDFium']}],errors:[]};}};
  await h.plugin.openImport();h.window.document.querySelector('[data-scan]').click();await tick();
  h.window.document.querySelector('[data-import]').click();await tick();
  assert.equal(h.seed['queue.json'].jobs.length,0);
  assert.match(String(h.messages[0]),/Set up PDF \/ Office worker/);
  h.plugin.onunload();
});
test('review escapes filenames and defaults transcription off',async()=>{
  const h=harness({'settings.json':{notebook:'book'}});await h.plugin.onload();
  h.plugin.worker={cancel(){},async request(){return {files:[{path:'D:/files/<script>.mp4',name:'<script>.mp4',format:'mp4',family:'video',size:40,sha256:'a'.repeat(64),missing:[]}],errors:[]};}};
  await h.plugin.openImport();h.window.document.querySelector('[data-path]').value='D:/files';h.window.document.querySelector('[data-scan]').click();await tick();
  assert.equal(h.window.document.querySelectorAll('script').length,0);
  assert.equal(h.window.document.querySelector('[data-speech="0"]').checked,false);
  assert.equal(h.window.document.querySelector('[data-ocr="0"]').checked,true);
  assert.ok(h.window.document.querySelector('[data-review]').textContent.includes('<script>.mp4'));
  h.plugin.onunload();
});
test('exact duplicate review opens existing artifact instead of queueing',async()=>{
  const h=harness({'settings.json':{notebook:'book'},'queue.json':{schema:1,jobs:[],artifacts:{['a'.repeat(64)]:'existing'}}});await h.plugin.onload();
  h.plugin.worker={cancel(){},async request(){return {files:[{path:'D:/file.txt',name:'file.txt',format:'txt',family:'text',size:40,sha256:'a'.repeat(64),missing:[]}],errors:[]};}};
  await h.plugin.openImport();h.window.document.querySelector('[data-path]').value='D:/file.txt';h.window.document.querySelector('[data-scan]').click();await tick();
  h.window.document.querySelector('[data-import]').click();await tick();
  assert.equal(h.tabs[0].doc.id,'existing');assert.equal(h.seed['queue.json'].jobs.length,0);
  h.plugin.onunload();
});
