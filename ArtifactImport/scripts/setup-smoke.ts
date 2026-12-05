import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {Worker} from '../src/worker';
import {defaults} from '../src/types';
async function main(){
  const root=resolve('.test-artifacts/setup-smoke'),installed=join(root,'artifact-import');await mkdir(installed,{recursive:true});
  const python='C:/Users/Administrator/AppData/Local/Programs/Python/Python313/python.exe';
  const extracted=spawnSync(python,['-c','import zipfile,sys;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])',resolve('dist/package.zip'),installed],{encoding:'utf8',windowsHide:true});
  assert.equal(extracted.status,0,extracted.stderr);
  const worker=new Worker();
  const settings={...structuredClone(defaults),python:'"'+python+'"'};
  settings.python=await worker.setup(installed,settings,text=>console.log(text.split('\n').slice(-2).join('\n')));
  const probe:any=await worker.request(installed,settings,{id:'setup-ready',action:'probe'});
  for(const name of ['defusedxml','pypdfium2','PIL','openpyxl'])assert.equal(probe.modules[name],true,name);
  assert.equal(probe.modules.faster_whisper,false,'Core-only setup does not install speech');
  await writeFile(join(root,'report.json'),JSON.stringify({date:new Date().toISOString(),setupSucceeded:true,quotedBootstrapPythonAccepted:true,coreModules:probe.modules,speechNotInstalled:true,pluginLocalPython:probe.python},null,2));
  console.log('Fresh extracted-package setup passed');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
