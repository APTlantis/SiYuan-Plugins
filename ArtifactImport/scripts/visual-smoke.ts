import {Worker} from '../src/worker';
import {defaults,type Result} from '../src/types';
import {resolve,join} from 'node:path';
import {readdir,readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
async function main(){
  const project=resolve('.'),root=process.env.ARTIFACT_INSTALLED_ROOT || project;
  const out=join(project,process.env.ARTIFACT_INSTALLED_ROOT?'.test-artifacts/installed-visual':'.test-artifacts/visual-repair');await mkdir(out,{recursive:true});
  const settings={...structuredClone(defaults),python:process.env.ARTIFACT_INSTALLED_ROOT?'':'"'+join(root,'.venv/Scripts/python.exe')+'"',tools:{soffice:'"C:/Program Files/LibreOffice/program/soffice.com"',pandoc:'"C:/Program Files/Pandoc/pandoc.exe"'}};
  const worker=new Worker();
  const availability:any=await worker.request(root,settings,{id:'probe',action:'probe'});
  assert.equal(availability.modules.pypdfium2,true);assert.ok(availability.tools.soffice);
  const sources=['E:/MEDIA/PDF/ASUTranscripts.pdf','E:/MEDIA/PDF/file_00000000078471f5a67d8437095b67bc-QB-Winget__An_Old-School_GUI.pdf','E:/MEDIA/PPT/aptlantis_studio_brand_guidelines_1.pptx','E:/MEDIA/PPT/CityHall_Governance_Standard_Theme_Seed.pptx','E:/MEDIA/PPT/presentation_2026-09-09_14-42.pptx'];
  const report=[];
  for(let i=0;i<sources.length;i++){
    const path=sources[i],before=createHash('sha256').update(await readFile(path)).digest('hex');
    const result=await worker.request<Result>(root,settings,{id:'visual-'+i,action:'convert',path,sha256:before,stage:join(out,String(i)),options:{ocr:true,originalOnly:false,transcribe:false}},e=>console.log(i,e.stage,e.current,e.total));
    const count=Number(result.metadata.slides || result.metadata.pages);
    const preview=result.assets.filter(a=>/^(slide|page)-\d+\.png$/.test(a.name));
    assert.ok(count>0);assert.equal(preview.length,count);assert.ok(result.sections[0].key.startsWith(result.family==='presentation'?'slides-':'pages-'));
    assert.equal(createHash('sha256').update(await readFile(path)).digest('hex'),before);
    for(const a of preview)assert.ok((await readFile(a.path)).length>1000);
    report.push({filename:result.filename,sha256:before,pagesOrSlides:count,previewImages:preview.length,sections:result.sections.map(s=>s.title),status:result.status,warnings:result.warnings,sourceUnchanged:true});
    console.log('Visual import passed:',result.filename,count,'images');
  }
  await writeFile(join(out,'report.json'),JSON.stringify({date:new Date().toISOString(),probe:availability,sources:report},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
