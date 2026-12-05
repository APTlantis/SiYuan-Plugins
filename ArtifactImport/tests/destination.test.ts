import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Publisher} from '../src/publisher';
import {validateDestination} from '../src/destination';
import {defaults,type Api,type Job} from '../src/types';

function queued():Job {
  return {id:'job',file:{path:'source.svg',name:'source.svg',size:1,format:'svg',family:'image',sha256:'a'.repeat(64),missing:[]},settings:{...structuredClone(defaults),notebook:'old'},options:{ocr:false,transcribe:false,originalOnly:true},status:'queued',stage:'Waiting'};
}
function api(notebooks:Array<{id:string;closed:boolean}>):Api {
  return {post:async <T>(path:string)=>{assert.equal(path,'/api/notebook/lsNotebooks');return {notebooks} as T;},upload:async()=>{throw new Error('Unexpected upload');}};
}
test('missing or closed destination stops publication before writes and preserves checkpoints',async()=>{
  for(const notebooks of [[{id:'new',closed:false}],[{id:'old',closed:true}]]) {
    const job=queued();job.publication={notebook:'old',rootPath:'/artifact',uploads:{original:'assets/original.svg'},documents:{},receipts:{}};
    const before=structuredClone(job);
    await assert.rejects(new Publisher(api(notebooks),async()=>{throw new Error('Unexpected save');}).publish(job,job.settings,()=>{}),/Destination notebook old is .*Configuration changes apply to new jobs/);
    assert.deepEqual(job,before);
  }
});
test('open original destination passes; mismatched checkpoint fails without an API call',async()=>{
  const job=queued();await validateDestination(api([{id:'old',closed:false}]),job);
  job.publication={notebook:'other',rootPath:'/artifact',uploads:{},documents:{},receipts:{}};
  await assert.rejects(validateDestination(api([]),job),/destinations differ/);
});
