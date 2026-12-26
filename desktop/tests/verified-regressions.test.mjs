import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {access,mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {LocalEngine} from '../src/engine.mjs';
import {cleanStage,createStage,ownedStage} from '../src/job-stage.mjs';
import {safeError} from '../src/media.mjs';
import {sessionRequired} from '../src/youtube-session.mjs';

const checksum=value=>createHash('sha256').update(value).digest('hex');
async function fixture(t){
  const dir=await mkdtemp(path.join(os.tmpdir(),'turbosave-verified-'));
  const engine=new LocalEngine({toolsDir:dir,stateDir:dir,downloadsDir:dir});
  engine.versions={};
  engine.run=async()=> 'fixture';
  t.after(async()=>{engine.proxy?.close();await rm(dir,{recursive:true,force:true});});
  return {dir,engine};
}
async function installedTool(dir,engine){
  const folder='node-v24.2.0-'+randomUUID();
  const target=path.join(dir,'managed-tools',folder,'node.exe');
  const bytes='MZ test executable';
  await mkdir(path.dirname(target),{recursive:true});
  await writeFile(target,bytes);
  const record={enabled:true,folder,files:[{name:'node',sha256:checksum(bytes)}]};
  await writeFile(path.join(dir,'tools-state.json'),JSON.stringify({node:record}));
  return {target,record};
}

test('failed rollback preserves the active record and binary on later prune',async t=>{
  const {dir,engine}=await fixture(t);
  const {target,record}=await installedTool(dir,engine);
  await engine.toolStore.restore();
  engine.toolStore.save=async()=>{throw Error('locked state file');};
  await assert.rejects(engine.toolStore.rollback('node'),/locked/);
  assert.deepEqual(engine.toolStore.records.node,record);
  await engine.toolStore.prune();
  assert.equal(engine.tool('node'),target);
  await access(target);
});

for(const name of ['state.json','media-library.json']){
  test(name+' parse failure is backed up, protected, and writable after reload',async t=>{
    const {dir,engine}=await fixture(t),file=path.join(dir,name);
    await writeFile(file,'{"corrupt":');
    await engine.init();
    if(name==='state.json')await engine.close();
    else await assert.rejects(engine.library.save(),/recover/i);
    assert.equal(await readFile(file,'utf8'),'{"corrupt":');
    const backup=(await readdir(dir)).find(entry=>entry.startsWith(name+'.corrupt-'));
    assert.ok(backup);
    assert.equal(await readFile(path.join(dir,backup),'utf8'),'{"corrupt":');
    if(name==='state.json'){
      const next=new LocalEngine({toolsDir:dir,stateDir:dir,downloadsDir:dir});next.run=engine.run;
      await writeFile(file,JSON.stringify({version:2,jobs:[]}));
      await next.init();
      await next.close();
      assert.deepEqual(JSON.parse(await readFile(file,'utf8')).jobs,[]);
    }else{
      await writeFile(file,JSON.stringify({version:1,entries:[]}));
      await engine.library.load();
      await engine.library.save();
    }
  });
}

test('unreadable state is left untouched even when backup also fails',async t=>{
  const {dir,engine}=await fixture(t);
  const unreadable=path.join(dir,'state.json');
  await mkdir(unreadable);
  const marker=path.join(unreadable,'keep');
  await writeFile(marker,'preserve');
  await engine.init();
  assert.match(engine.snapshot().recoveryWarning,/could not read state\.json or create a backup/i);
  await assert.rejects(engine.save(),/recover/i);
  await engine.close();
  assert.equal(await readFile(marker,'utf8'),'preserve');
});

test('transient file lock preserves installed yt-dlp and managed tools',async t=>{
  const {dir,engine}=await fixture(t);
  const {target}=await installedTool(dir,engine);
  const updates=path.join(dir,'engine-updates');
  await mkdir(updates);
  const yt=path.join(updates,'yt-dlp-2026.12.06.exe');
  const bytes='MZ verified downloader';
  await writeFile(yt,bytes);
  await writeFile(path.join(dir,'engine-update.json'),JSON.stringify({version:'2026.12.06',sha256:checksum(bytes)}));
  const verify=engine.verifier.verify.bind(engine.verifier);
  engine.verifier.verify=async()=>{throw Object.assign(Error('temporarily locked'),{code:'EBUSY'});};
  await engine.loadDownloader();
  await engine.toolStore.restore();
  await engine.toolStore.prune();
  await access(yt);await access(target);
  assert.notEqual(engine.tool('yt-dlp'),yt);
  assert.notEqual(engine.tool('node'),target);
  engine.verifier.verify=verify;
  await engine.loadDownloader();await engine.toolStore.restore();
  assert.equal(engine.tool('yt-dlp'),yt);
  assert.equal(engine.tool('node'),target);
});

function jobFixture(dir){
  return {id:'job',status:'queued',source:'https://1.1.1.1/video',directory:dir,
    title:'Fixture',allowDuplicate:true,createdAt:Date.now(),format:{selector:'v',extension:'mp4',kind:'video',quality:'480p',width:640,height:480}};
}
test('Instagram reauthentication pauses a queued transfer and retains its partial',async t=>{
  const {dir,engine}=await fixture(t),job=jobFixture(dir);
  const stage=await createStage(job);
  await writeFile(path.join(stage,'media.mp4.part'),'partial');
  engine.jobs=[job];engine.baseArgs=()=>[];
  engine.run=async()=>{throw sessionRequired('instagram');};
  await engine.pump();
  assert.equal(job.status,'paused');
  assert.equal(job.needsRefresh,true);
  await access(path.join(stage,'media.mp4.part'));
});

test('source error classification distinguishes access, missing media, and verification',()=>{
  assert.match(safeError('HTTP Error 403 caused by Cloudflare anti-bot challenge'),/sign-in or verification/);
  assert.doesNotMatch(safeError('robotics reference ID 129429, unavailable response'),/sign-in or verification/);
  assert.match(safeError('HTTP Error 429: Too Many Requests'),/sign-in or verification/);
  assert.match(safeError('HTTP Error 404: Not Found'),/not found/i);
});

test('history clearing and eviction retain cleanup ownership until startup',async t=>{
  const {dir,engine}=await fixture(t);
  const old={...jobFixture(dir),id:'old',createdAt:0,status:'failed'};
  const other={...old,id:'other',createdAt:200};
  const stages=await Promise.all([createStage(old),createStage(other)]);
  for(const [index,stage] of stages.entries()){
    await writeFile(path.join(stage,'media.mp4.part'),'partial');
    await assert.rejects(cleanStage([old,other][index],{remove:async target=>{
      assert.equal(path.basename(target),'media.mp4.part');
      throw Object.assign(Error('locked partial'),{code:'EBUSY'});
    }}),{code:'EBUSY'});
    assert.equal(await ownedStage([old,other][index]),stage);
  }
  engine.jobs=[...Array.from({length:98},(_,i)=>({...old,id:'x'+i,createdAt:i+1,stageName:undefined})),other,old];
  engine.media.set('new',{source:'https://1.1.1.1/new',title:'New',created:Date.now(),formats:[{...old.format,id:'0'}]});
  engine.pump=async()=>{};
  await engine.enqueue({mediaId:'new',formatId:'0'});
  assert.equal(engine.jobs.some(job=>job.id==='old'),false);
  await engine.clearHistory();
  const next=new LocalEngine({toolsDir:dir,stateDir:dir,downloadsDir:dir});next.run=engine.run;
  await next.init();
  try{for(const stage of stages)await assert.rejects(access(stage),{code:'ENOENT'});}
  finally{await next.close();}
});

test('failed empty-directory removal restores the owner marker for retry',async t=>{
  const {dir}=await fixture(t),job=jobFixture(dir);
  const stage=await createStage(job);
  await assert.rejects(cleanStage(job,{removeDirectory:async()=>{
    throw Object.assign(Error('locked directory'),{code:'EBUSY'});
  }}),{code:'EBUSY'});
  assert.equal(await ownedStage(job),stage);
  await cleanStage(job);
  await assert.rejects(access(stage),{code:'ENOENT'});
});

test('inspect verifies unknown generic page candidates and preserves direct files',async t=>{
  const {engine}=await fixture(t);
  engine.ready=true;engine.baseArgs=()=>[];
  let checks=0;
  engine.verifyMediaIdentity=async()=>{checks++;return false;};
  engine.run=async()=>JSON.stringify({extractor_key:'Generic',format_id:'raw',ext:'mp4',url:'https://1.1.1.1/fixture.mp4'});
  await assert.rejects(engine.inspect('https://1.1.1.1/explore',{preview:false}),/downloadable/i);
  assert.equal(checks,1);
  assert.ok((await engine.inspect('https://1.1.1.1/fixture.mp4',{preview:false})).formats.length);
  assert.equal(checks,1);
});

test('final verification records actual dimensions and a rendition mismatch',async t=>{
  const {dir,engine}=await fixture(t),job=jobFixture(dir);
  engine.jobs=[job];engine.baseArgs=()=>[];
  engine.library.compare=async()=>({});
  engine.library.record=async()=>{};
  engine.run=async(file,args)=>{
    if(file===engine.tool('yt-dlp')){
      await writeFile(args[args.indexOf('--output')+1].replace('%(ext)s','mp4'),'sample');
      return '';
    }
    assert.match(args[args.indexOf('-show_entries')+1],/width,height/);
    return JSON.stringify({streams:[{codec_type:'video',width:854,height:480,side_data_list:[{rotation:-90}]}]});
  };
  await engine.pump();
  assert.equal(job.status,'completed');
  assert.deepEqual(job.savedDimensions,{width:854,height:480,rotation:-90});
  assert.match(job.dimensionWarning,/640×480.*854×480/);
});

test('ffprobe rejection surfaces a verification message and cleans the stage',async t=>{
  const {dir,engine}=await fixture(t),job=jobFixture(dir);
  engine.jobs=[job];engine.baseArgs=()=>[];
  engine.run=async(file,args)=>{
    if(file!==engine.tool('yt-dlp'))throw Error('moov atom not found: local diagnostic');
    await writeFile(args[args.indexOf('--output')+1].replace('%(ext)s','mp4'),'invalid bytes');
  };
  await engine.pump();
  assert.equal(job.status,'failed');
  assert.match(job.error,/verify the finished media file/i);
  assert.equal(job.stageName,undefined);
});
