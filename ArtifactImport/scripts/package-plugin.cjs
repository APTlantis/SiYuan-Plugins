// ZipPlugin's early asset hook captures JavaScript before minification.
// Package at REPORT so the ZIP contains the exact bytes tested in dist.
const {Compilation,sources}=require('webpack');
const {ZipFile}=require('yazl');
module.exports=class FinalPackage {
  apply(compiler){
    compiler.hooks.thisCompilation.tap('FinalPackage',compilation=>{
      compilation.hooks.processAssets.tapPromise({name:'FinalPackage',stage:Compilation.PROCESS_ASSETS_STAGE_REPORT},async()=>{
        const zip=new ZipFile(),chunks=[];
        const complete=new Promise((resolve,reject)=>{zip.outputStream.on('data',b=>chunks.push(b));zip.outputStream.on('error',reject);zip.outputStream.on('end',resolve);});
        for(const asset of compilation.getAssets().sort((a,b)=>a.name.localeCompare(b.name))){
          if(asset.name.endsWith('.map') || asset.name==='package.zip')continue;
          const content=asset.source.source();
          zip.addBuffer(Buffer.isBuffer(content)?content:Buffer.from(content),asset.name.replaceAll('\\','/'),{mtime:new Date('2026-10-13T00:00:00Z')});
        }
        zip.end();await complete;
        compilation.emitAsset('package.zip',new sources.RawSource(Buffer.concat(chunks)));
      });
    });
  }
};
