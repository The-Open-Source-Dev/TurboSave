// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {lstat,mkdir,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {extractFile,listPackage} from '@electron/asar';
import {engineNames} from '../src/tool-verifier.mjs';

export async function verifyEngineFreePackage(directory,publishers){
  const archive=path.join(directory,'resources','app.asar');
  const embedded=JSON.parse(extractFile(archive,path.join('build-resources','engines-manifest.json')).toString('utf8'));
  assert.deepEqual(embedded.publishers,publishers,'Packaged publisher pins differ from engines.lock.json');
  const names=new Set(engineNames.map(name=>name+'.exe'));
  assert.equal(listPackage(archive).some(file=>names.has(path.basename(file).toLowerCase())),false,'Engine executable found in app.asar');
  await assert.rejects(lstat(path.join(directory,'resources','tools')),{code:'ENOENT'},'The installed resources must be engine-free');
}

export async function withManagedTestProfile(work){
  const id='turbosave-setup-test-'+randomUUID();
  const profile=path.join(os.tmpdir(),id);
  await mkdir(profile);
  try{return await work(profile,{TURBOSAVE_SETUP_TEST_PROFILE:id});}
  finally{await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
}

export async function runPackagedCheck(exe,flag,report,env,timeout=120_000){
  const child=spawn(exe,[flag,'--noerrdialogs','--disable-gpu'],{
    cwd:path.dirname(exe),windowsHide:true,env:{...process.env,...env,TURBOSAVE_IPC_REPORT:report},
    stdio:['ignore','pipe','pipe'],
  });
  let output='';
  for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{output=(output+chunk).slice(-20_000);});
  const exit=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{child.kill();reject(Error('Packaged check timed out: '+flag+' '+output));},timeout);
    child.once('error',error=>{clearTimeout(timer);reject(error);});
    child.once('close',code=>{clearTimeout(timer);resolve(code);});
  });
  const result=await readFile(report,'utf8').then(JSON.parse).catch(error=>{
    if(error.code==='ENOENT')return null;
    throw error;
  });
  return {exit,output,report:result};
}

export async function verifyManagedSetup(exe,profile,env,version){
  const result=await runPackagedCheck(exe,'--setup-self-test',path.join(profile,'setup-report.json'),env,1_000_000);
  const setup=result.report;
  assert.equal(result.exit,0,result.output);
  assert.ok(setup?.ok,setup?.error||result.output);
  assert.equal(setup.version,version);
  assert.equal(setup.packaged,true);
  assert.equal(setup.neededSetup,true);
  for(const name of engineNames)assert.match(setup.engines?.[name]||'',/\d+\.\d+/);
}
