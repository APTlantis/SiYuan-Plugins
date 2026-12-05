import type {Api,Job} from './types';

export async function validateDestination(api:Api,job:Job):Promise<void> {
  const id=job.publication?.notebook || job.settings.notebook;
  if(!id) throw new Error('Choose a destination notebook in Configure Artifact Import.');
  if(job.publication && id!==job.settings.notebook) throw new Error('Saved publication and job destinations differ. Preserve the checkpoint and review recovery before retrying.');
  const {notebooks}=await api.post<{notebooks:Array<{id:string;closed:boolean}>}>('/api/notebook/lsNotebooks',{});
  const notebook=notebooks.find(n=>n.id===id);
  if(!notebook || notebook.closed) throw new Error(`Destination notebook ${id} is ${notebook?'closed':'missing from this workspace'}. Open or restore the original notebook in its workspace, then Retry missing stages. Configuration changes apply to new jobs; retries keep their saved destination to avoid duplicate imports.`);
}
