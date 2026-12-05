import {spawn, type ChildProcessWithoutNullStreams} from 'node:child_process';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {StringDecoder} from 'node:string_decoder';
import {normalizeSettings} from './core';
import type {Settings} from './types';

export class Worker {
  private child?: ChildProcessWithoutNullStreams;
  async setup(root:string,settings:Settings,progress:(text:string)=>void):Promise<string> {
    if(this.child) throw new Error('Pause the queue before setting up the worker.');
    const python=normalizeSettings(settings).python || 'python';
    const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',join(root,'setup.ps1'),'-Python',python],{windowsHide:true,stdio:'pipe'});
    this.child=child;
    try {
      await new Promise<void>((resolve,reject)=>{
        let output='';
        const record=(chunk:Buffer)=>{output=(output+chunk.toString('utf8')).slice(-8000);progress(output);};
        child.stdout.on('data',record);child.stderr.on('data',record);
        child.on('error',reject);
        child.on('exit',code=>code===0?resolve():reject(new Error(`Worker setup failed (${code}). ${output}`)));
        child.stdin.end();
      });
      return join(root,'.venv','Scripts','python.exe');
    } finally {this.child=undefined;}
  }
  cancel(): void {
    const child = this.child;
    if (child?.pid) {
      if (process.platform === 'win32') spawn('taskkill', ['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});
      else child.kill('SIGTERM');
    }
  }
  async request<T>(root: string, settings: Settings, request: Record<string,unknown>, progress: (event:any)=>void = ()=>{}): Promise<T> {
    if (this.child) throw new Error('A conversion worker is already active');
    settings=normalizeSettings(settings);
    const local=join(root,'.venv','Scripts','python.exe');
    const python = settings.python || (existsSync(local)?local:'python');
    const child = spawn(python,['-u',join(root,'worker','worker.py')],{
      windowsHide:true,stdio:'pipe', env:{...process.env,PYTHONIOENCODING:'utf-8',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'}
    });
    this.child = child;
    try {
      return await new Promise<T>((resolve,reject)=>{
        let buffer = '', stderr = '', done = false;
        const stdoutDecoder=new StringDecoder('utf8'),stderrDecoder=new StringDecoder('utf8');
        const timer = setTimeout(()=>{this.cancel(); finish(new Error('Worker exceeded three-hour limit. Retry or choose Original only.'));},3*60*60*1000);
        const finish = (error?:Error,value?:T)=>{
          if (done) return;
          done = true; clearTimeout(timer); child.stdin.end();
          error ? reject(error) : resolve(value!);
        };
        child.on('error',e=>finish(new Error(`Worker could not start: ${e.message}. Configure Python and run setup.ps1.`)));
        child.stdin.on('error',e=>finish(new Error(`Worker input failed: ${e.message}. Use Configure Artifact Import → Set up PDF / Office worker.`)));
        child.stderr.on('data',chunk=>{stderr=(stderr+stderrDecoder.write(chunk)).slice(-4000);});
        child.stdout.on('data',chunk=>{
          buffer += stdoutDecoder.write(chunk);
          if (buffer.length>64*1024*1024) {this.cancel(); finish(new Error('Worker response exceeded 64 MB')); return;}
          let index;
          while ((index=buffer.indexOf('\n'))>=0) {
            const line=buffer.slice(0,index); buffer=buffer.slice(index+1);
            try {
              const event=JSON.parse(line);
              if (event.id!==request.id) continue;
              if (event.event==='progress') progress(event);
              if (event.event==='error') finish(new Error(event.message));
              if (event.event==='result') finish(undefined,event.data);
            } catch (e) {finish(new Error(`Invalid worker protocol: ${String(e)}`));}
          }
        });
        child.on('exit',code=>finish(new Error(`Worker stopped (${code ?? 'cancelled'}). ${stderr}`)));
        child.stdin.write(JSON.stringify({...request,settings})+'\n');
      });
    } finally {
      if (child.exitCode===null) child.kill();
      this.child=undefined;
    }
  }
}
