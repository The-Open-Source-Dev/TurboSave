import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import test from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {LocalEngine} from '../src/engine.mjs';
import {transferArtifact} from '../src/update-artifact.mjs';

async function fixture(t){
  const folder=await mkdtemp(path.join(os.tmpdir(),'turbosave-transfer-test-'));
  t.after(()=>rm(folder,{force:true,recursive:true}));
  return folder;
}

test('progress extends a download deadline but ordinary output cannot mask a stall',async t=>{
  const folder=await fixture(t);
  const engine=new LocalEngine({stateDir:folder,toolsDir:folder,downloadsDir:folder});
  engine.verifier.verify=async()=>{};
  const options={inactivityTimeout:3000,onLine:line=>line.startsWith('progress:')};
  try{
    await engine.runVerified(process.execPath,['-e',`
    let count=0;
    const timer=setInterval(()=>{
      console.log('progress:'+ ++count);
      if(count===12)clearInterval(timer);
    },300);
  `],options);
    await assert.rejects(engine.runVerified(process.execPath,['-e',`
    console.log('progress:1');
    setInterval(()=>console.log('diagnostic'),100);
    `],options),error=>error.retryable&&/stalled/.test(error.message));
  }finally{await engine.close();}
});

test('update payload is written before the stream ends and hashes split executable headers',async t=>{
  const folder=await fixture(t),file=path.join(folder,'installer.part');
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  async function* chunks(){
    yield Buffer.from('M');
    yield Buffer.from('Z');
    await gate;
    yield Buffer.from('fixture');
  }
  const progress=[];
  const download=transferArtifact(Readable.from(chunks()),file,{limit:20,onProgress:bytes=>progress.push(bytes)});
  try{
    for(let attempt=0;attempt<100;attempt++){
      const details=await stat(file).catch(()=>null);
      if(details?.size===2)break;
      await delay(10);
    }
    assert.equal((await stat(file)).size,2);
  }finally{release();}
  const expected=Buffer.from('MZfixture');
  assert.deepEqual(await download,{bytes:expected.length,magic:'MZ',sha256:createHash('sha256').update(expected).digest('hex')});
  assert.deepEqual(await readFile(file),expected);
  assert.deepEqual(progress,[1,2,expected.length]);
});

test('stream failures clean up owned files and preserve a conflicting destination',async t=>{
  const folder=await fixture(t),file=path.join(folder,'update.part');
  await assert.rejects(transferArtifact(Readable.from([Buffer.from('MZ'),Buffer.from('large')]),file,{limit:4}),/too large/);
  async function* interrupted(){yield Buffer.from('MZ');throw Error('interrupted');}
  await assert.rejects(transferArtifact(Readable.from(interrupted()),file,{limit:20}),/interrupted/);
  const abort=new AbortController();
  await assert.rejects(transferArtifact(Readable.from([Buffer.from('MZ')]),file,{
    limit:20,signal:abort.signal,onProgress:()=>abort.abort(),
  }),{name:'AbortError'});
  assert.deepEqual(await readdir(folder),[]);
  await writeFile(file,'existing');
  await assert.rejects(transferArtifact(Readable.from([Buffer.from('MZ')]),file,{limit:20}),{code:'EEXIST'});
  assert.equal(await readFile(file,'utf8'),'existing');
});
