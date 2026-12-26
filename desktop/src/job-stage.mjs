// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,readFile,lstat,realpath,readdir,rm,rmdir} from 'node:fs/promises';
const deletionOptions={recursive:true,force:true,maxRetries:5,retryDelay:200};
export async function ownedStage(job){
  if(typeof job.directory!=='string'||!path.isAbsolute(job.directory)||typeof job.stageName!=='string'||!/^\.turbosave-[A-Za-z0-9_-]+$/.test(job.stageName)||typeof job.stageToken!=='string')return null;
  const root=path.resolve(job.directory),stage=path.join(root,job.stageName);
  try{
    const info=await lstat(stage),marker=path.join(stage,'.owner.json'),markerInfo=await lstat(marker);
    if(!info.isDirectory()||info.isSymbolicLink()||!markerInfo.isFile()||markerInfo.isSymbolicLink()||markerInfo.size>1024)return null;
    if(path.dirname(await realpath(stage))!==await realpath(root))return null;
    const owner=JSON.parse(await readFile(marker,'utf8'));return owner.jobId===job.id&&owner.token===job.stageToken?stage:null;
  }catch(error){
    if(error.code==='ENOENT'||error instanceof SyntaxError)return null;
    throw error;
  }
}
export async function createStage(job){
  const stage=await mkdtemp(path.join(path.resolve(job.directory),'.turbosave-'));
  job.stageName=path.basename(stage);job.stageToken=randomUUID();
  await writeFile(path.join(stage,'.owner.json'),JSON.stringify({jobId:job.id,token:job.stageToken}),{flag:'wx',mode:0o600});return stage;
}
export async function cleanStage(job,{remove=rm,removeDirectory=rmdir}={}){
  const stage=await ownedStage(job);
  if(stage){
    // A recursive removal may delete the ownership marker before hitting a locked part.
    for(const name of await readdir(stage))if(name!=='.owner.json')await remove(path.join(stage,name),deletionOptions);
    if(await ownedStage(job)!==stage)throw Error('The temporary folder changed during cleanup.');
    const identity=await lstat(stage),marker=path.join(stage,'.owner.json');
    await remove(marker,{force:true});
    try{await removeDirectory(stage);}
    catch(error){
      if(error.code!=='ENOENT'){
        const current=await lstat(stage);
        if(current.isDirectory()&&!current.isSymbolicLink()&&current.dev===identity.dev&&current.ino===identity.ino){
          await writeFile(marker,JSON.stringify({jobId:job.id,token:job.stageToken}),{flag:'wx',mode:0o600});
        }
        throw error;
      }
    }
  }
  delete job.stageName;delete job.stageToken;
}
