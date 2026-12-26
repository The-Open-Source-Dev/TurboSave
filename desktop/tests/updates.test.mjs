import {EventEmitter} from 'node:events';
import test from 'node:test';import assert from 'node:assert/strict';import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {UpdateService,newer,checksumFor,githubBytes,desktopRepo,launchAppInstaller} from '../src/updates.mjs';
import manifest from '../build-resources/engines-manifest.json' with {type:'json'};
import {mkdtemp,readdir,readFile,rm,writeFile} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {artifactSource,transferArtifact} from '../src/update-artifact.mjs';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const downloadFixture=read=>async (url,destination,options)=>transferArtifact(artifactSource(await read(url)),destination,options);

test('app installation requires a pinned signature and matching unexpired installer file',async t=>{
 const folder=await mkdtemp(path.join(os.tmpdir(),'turbosave-installer-'));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const trust={version:1,keys:[{id:'test-key',publicKey:publicKey.export({type:'spki',format:'der'}).toString('base64')}]};
 const latest='0.8.0-beta.7',tag='desktop-v'+latest,name=`TurboSave-Desktop-${latest}-setup.exe`;
 const binary=Buffer.from('MZ non-executable test fixture'),asset={name,bytes:binary.length,sha256:createHash('sha256').update(binary).digest('hex')};
 const now=Date.now();
 const record={schema:1,repository:desktopRepo,version:latest,issuedAt:new Date(now-3_600_000).toISOString(),expiresAt:new Date(now+3_600_000).toISOString(),assets:[asset]};
 const expired={...record,expiresAt:new Date(now-60_000).toISOString()};
 let result=binary,mode='valid';
 const read=async url=>{
   if(url.includes('api.github.com'))return Buffer.from(JSON.stringify([{tag_name:tag,assets:[{name,size:asset.bytes,browser_download_url:`https://github.com/${desktopRepo}/releases/download/${tag}/${name}`}]}]));
   const bytes=Buffer.from(JSON.stringify(mode==='expired'?expired:record));
   if(url.endsWith('.sig.json'))return Buffer.from(JSON.stringify({algorithm:'Ed25519',keyId:'test-key',signature:sign(null,mode==='bad signature'?Buffer.from('wrong manifest'):bytes,privateKey).toString('base64')}));
   if(url.endsWith('.json'))return bytes;
   if(mode==='interrupted')throw Error('interrupted fixture');
   return result;
 };
 const service=new UpdateService({engine:{},appVersion:'0.8.0-beta.6',trust,read,download:downloadFixture(read),canInstallApp:true});
 const info=await service.check('app');assert.equal(info.verifiedInstaller,true);
 const installer=await service.downloadInstaller(info,folder);
 assert.equal(installer,path.join(folder,name));assert.deepEqual(await readFile(installer),binary);
 await rm(installer);
 result=Buffer.from(binary);result[3]^=1;
 await assert.rejects(service.downloadInstaller(info,folder),/verification failed/);
 mode='interrupted';await assert.rejects(service.downloadInstaller(info,folder),/interrupted/);
 mode='expired';await assert.rejects(service.downloadInstaller(info,folder),/expired/);
 mode='bad signature';await assert.rejects(service.downloadInstaller(info,folder),/signature verification failed/);
 assert.deepEqual(await readdir(folder),[]);
 const fallback=await service.check('app',{force:true});assert.equal(fallback.available,true);assert.ok(fallback.verificationMessage);
 const untrusted=new UpdateService({engine:{},appVersion:'0.8.0-beta.6',trust:{version:1,keys:[]},read});
 await assert.rejects(untrusted.downloadInstaller(info,folder),/no trusted app update key/);
});

test('offline setup rejects an unverified local file without calling the installer or network',async t=>{
 const folder=await mkdtemp(path.join(os.tmpdir(),'turbosave-offline-'));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 const ff=manifest.publishers.ff;
 await writeFile(path.join(folder,path.posix.basename(new URL(ff.url).pathname)),'corrupt archive');
 let installs=0,reads=0;
 const engine={stateDir:folder,versions:{'yt-dlp':'2026.10.26',ffmpeg:'Not available',ffprobe:'Not available',node:'v24.22.1'},
   changed(){},pump(){},assertIdleForUpdate(){},toolStore:{install(){installs++;}}};
 const service=new UpdateService({engine,read:async()=>{reads++;}});
 await service.repair({offlineDirectory:folder});
 assert.equal(installs,0);assert.equal(reads,0);assert.equal(engine.ready,false);
 assert.match(engine.engineUpdateWarning,/Offline setup could not verify or install ffmpeg/);
 assert.deepEqual(await readdir(folder),[path.posix.basename(new URL(ff.url).pathname)]);
});

test('daily checks reuse fresh metadata and stop advertising installed or newer versions',async()=>{
 const stateDir=await mkdtemp(path.join(os.tmpdir(),'turbosave-daily-'));
 await writeFile(path.join(stateDir,'engine-check.json'),JSON.stringify({checkedAt:Date.now(),results:[
  {kind:'yt-dlp',latest:'2026.11.27',available:true},{kind:'ffmpeg',latest:'9.0.2',available:true},{kind:'node',latest:'v24.22.3',available:true}
 ]}));
 const engine={stateDir,settings:{dailyEngineChecks:true},ready:true,versions:{'yt-dlp':'2026.11.27',ffmpeg:'ffmpeg version 9.0.3-essentials_build',node:'v24.22.3'},changed(){}};
 const service=new UpdateService({engine,read:async()=>{throw Error('Fresh cache must not contact the network.');}});
 const record=await service.dailyCheck();assert.equal(record.results.length,3);assert.ok(record.results.every(result=>result.available===false));assert.equal(engine.ready,true);assert.equal(engine.maintenance,undefined);
});

test('slow or offline update checks leave healthy engines usable',async()=>{
 const stateDir=await mkdtemp(path.join(os.tmpdir(),'turbosave-background-check-'));
 const engine={stateDir,settings:{dailyEngineChecks:true},ready:true,versions:{'yt-dlp':'2026.11.26',ffmpeg:'ffmpeg version 9.0.1',node:'v24.22.3'},changed(){}};
 let release;const gate=new Promise(resolve=>release=resolve),service=new UpdateService({engine});
 service.check=async kind=>{await gate;if(kind==='ffmpeg')throw Error('offline');return {kind,latest:kind==='yt-dlp'?'2026.11.27':'v24.22.3',available:true};};
 const checking=service.dailyCheck({force:true});
 assert.equal(engine.ready,true);assert.equal(engine.maintenance,undefined);release();
 const result=await checking;assert.equal(result.results[0].available,true);assert.match(result.results[1].error,/unavailable/);assert.equal(result.results[2].available,false);assert.equal(engine.ready,true);
});

test('repair keeps healthy older tools instead of silently upgrading them',async()=>{
 const versions={'yt-dlp':'2025.01.01',ffmpeg:'ffmpeg version 7.0',ffprobe:'ffprobe version 7.0',node:'v24.1.0'},before={...versions};let reads=0;
 const engine={versions,ready:true,changed(){},pump(){},assertIdleForUpdate(){}};
 const service=new UpdateService({engine,read:async()=>{reads++;throw Error('Healthy tools must not be downloaded automatically.');}});
 assert.equal(service.needsSetup(),false);await service.repair();assert.equal(reads,0);assert.deepEqual(versions,before);assert.equal(engine.ready,true);
});

test('first-launch setup uses pinned providers, retries a missing pair and keeps healthy tools',async t=>{
  const stateDir=await mkdtemp(path.join(os.tmpdir(),'turbosave-tools-'));
  t.after(()=>rm(stateDir,{recursive:true,force:true}));
  const {yt,node}=manifest.publishers,binary=Buffer.from('test archive');
  const ff={...manifest.publishers.ff,sha256:digest(binary)};
  const visited=[];
  let offline=true;
  const engine={stateDir,versions:{'yt-dlp':yt.version,ffmpeg:'ffmpeg version 8.0',ffprobe:'Not available',node:node.version},
    assertIdleForUpdate(){},changed(){},pump(){},
    toolStore:{async install(kind,file,record){
      assert.equal(kind,'ffmpeg');
      assert.deepEqual(record,ff);
      assert.deepEqual(await readFile(file),binary);
      engine.versions.ffmpeg='ffmpeg version '+ff.version;
      engine.versions.ffprobe='ffprobe version '+ff.version;
    }}};
  const service=new UpdateService({engine,publishers:{yt,ff,node},download:downloadFixture(async url=>{
    visited.push(url);
    if(offline)throw Error('offline');
    return binary;
  })});
  assert.equal(service.needsSetup(),true);
  await service.repair();
  assert.equal(engine.ready,false);
  assert.match(engine.engineUpdateWarning,/Retry setup/);
  offline=false;
  await service.repair();
  assert.equal(engine.ready,true);
  assert.equal(service.needsSetup(),false);
  await service.repair();
  assert.deepEqual(visited,[ff.url,ff.url]);
  assert.deepEqual(await readdir(stateDir),[]);
});

test('desktop update discovery selects a newer installable Windows release only',async()=>{
 const asset=(version,tag,type='setup')=>({name:`TurboSave-Desktop-${version}-${type}.exe`,size:100,browser_download_url:`https://github.com/${desktopRepo}/releases/download/${tag}/TurboSave-Desktop-${version}-${type}.exe`});
 const releases=[
  {tag_name:'android-v9.0.0',assets:[asset('9.0.0','android-v9.0.0')]},
  {tag_name:'desktop-v0.9.0-source',assets:[]},
  {tag_name:'desktop-v0.8.0-beta.6',assets:[]},
  {tag_name:'desktop-v0.8.0-beta.5',assets:[asset('0.8.0-beta.5','desktop-v0.8.0-beta.5')]},
  {tag_name:'desktop-v0.8.0-beta.7',assets:[asset('0.8.0-beta.7','desktop-v0.8.0-beta.7','portable')]},
  {tag_name:'desktop-v1.0.0',draft:true,assets:[asset('1.0.0','desktop-v1.0.0')]}
 ];
 let requested;const service=new UpdateService({engine:{},appVersion:'0.8.0-beta.5',read:async url=>{requested=url;return Buffer.from(JSON.stringify(releases));}});
 const info=await service.check('app');assert.equal(requested,`https://api.github.com/repos/${desktopRepo}/releases?per_page=100`);assert.equal(info.available,true);assert.equal(info.latest,'0.8.0-beta.7');assert.equal(info.releaseUrl,`https://github.com/${desktopRepo}/releases/tag/desktop-v0.8.0-beta.7`);
 releases[4].assets[0].browser_download_url='https://evil.example/setup.exe';assert.equal((await service.check('app',{force:true})).available,false);
});
test('source-only and Android releases do not claim a Windows update',async()=>{
 const service=new UpdateService({engine:{},appVersion:'0.8.0-beta.5',read:async()=>Buffer.from(JSON.stringify([{tag_name:'desktop-v0.8.0-beta.5-source',assets:[]},{tag_name:'android-v1.5.3-source',assets:[]}]))});
 const info=await service.check('app');assert.equal(info.available,false);assert.match(info.message,/No newer installable Windows release/);assert.equal(info.releaseUrl,undefined);
});
test('release comparisons and checksum parsing reject ambiguous update inputs',async()=>{
 assert.equal(newer('0.10.0','0.9.9'),true);assert.equal(newer('2026.10.26.1','2026.10.26'),true);assert.equal(newer('0.8.0-beta.6','0.8.0-beta.5'),true);assert.equal(newer('0.8.0','0.8.0-beta.5'),true);assert.equal(newer('0.8.0-beta.5','0.8.0'),false);assert.equal(newer('0.4.0','0.4.0'),false);assert.equal(newer('garbage','0.4.0'),false);
 const digest='a'.repeat(64);assert.equal(checksumFor(`${digest}  yt-dlp.exe\n`,'yt-dlp.exe'),digest);assert.throws(()=>checksumFor(`${digest}  other.exe`,'yt-dlp.exe'));
 for(const url of ['http://github.com/file','https://evil.example/file','https://github.com.evil.example/file','https://user:pass@github.com/file'])await assert.rejects(()=>githubBytes(url),/trusted/);
});
test('official engine update is checksum-verified before it can be installed',async t=>{
 const stateDir=await mkdtemp(path.join(os.tmpdir(),'turbosave-tool-update-'));
 t.after(()=>rm(stateDir,{recursive:true,force:true}));
 const binary=Buffer.from('MZverified fixture'),hash=createHash('sha256').update(binary).digest('hex'),visits=[];let installed=false;
 const engine={stateDir,settings:{},versions:{'yt-dlp':'2026.10.25'},assertIdleForUpdate(){},changed(){},pump(){},async installDownloader(file,version,digest){assert.deepEqual(await readFile(file),binary);assert.equal(version,'2026.10.26');assert.equal(digest,hash);installed=true;}};
 const read=async url=>{visits.push(url);return url.includes('api.github.com')?Buffer.from(JSON.stringify({tag_name:'2026.10.26'})):url.endsWith('SHA2-256SUMS')?Buffer.from(`${hash}  yt-dlp.exe`):binary;};
 const service=new UpdateService({engine,appVersion:'0.5.0',read,download:downloadFixture(read)});assert.equal((await service.installDownloader()).installed,true);assert.equal(installed,true);assert.ok(visits.every(url=>url.startsWith('https://api.github.com/repos/yt-dlp/yt-dlp/')||url.startsWith('https://github.com/yt-dlp/yt-dlp/releases/download/')));assert.equal(engine.maintenance,false);
 installed=false;const tampered=new UpdateService({engine,appVersion:'0.5.0',read,download:downloadFixture(async()=>Buffer.from('MZtampered'))});await assert.rejects(()=>tampered.installDownloader(),/verification failed/);assert.equal(installed,false);assert.equal(engine.maintenance,false);
 assert.deepEqual(await readdir(stateDir),[]);
});


test('app checks publish startup state, reuse the daily cache and skip installer checks for portable copies',async t=>{
 const folder=await mkdtemp(path.join(os.tmpdir(),'turbosave-app-check-'));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 const latest='0.8.0-beta.9',tag='desktop-v'+latest,name=`TurboSave-Desktop-${latest}-setup.exe`;
 const releases=[{tag_name:tag,assets:[{name,size:20,browser_download_url:`https://github.com/${desktopRepo}/releases/download/${tag}/${name}`}]}];
 let reads=0,changes=0;
 const read=async url=>{assert.match(url,/^https:\/\/api\.github\.com/);reads++;return Buffer.from(JSON.stringify(releases));};
 const engine={stateDir:folder,changed(){changes++;}};
 const service=new UpdateService({engine,appVersion:'0.8.0-beta.8',read});
 const info=await service.check('app');
 assert.equal(engine.appUpdate,info);assert.equal(info.latest,latest);assert.equal(info.verifiedInstaller,false);
 assert.equal(await service.check('app'),info);assert.equal(reads,1);
 const next=new UpdateService({engine,appVersion:latest,read});
 assert.equal((await next.check('app')).available,false);assert.equal(reads,1);
 await next.check('app',{force:true});assert.equal(reads,2);assert.equal(changes,3);
});

test('update all forces a check, skips unavailable engines, and holds maintenance across sequential installs',async t=>{
 const stateDir=await mkdtemp(path.join(os.tmpdir(),'turbosave-tool-batch-'));
 t.after(()=>rm(stateDir,{recursive:true,force:true}));
 const binary=Buffer.from('fixture');
 const statuses=[],installs=[];
 const engine={stateDir,versions:{},changed(){if(this.toolStatus)statuses.push(this.toolStatus);},pump(){assert.equal(this.maintenance,false);},
  assertIdleForUpdate(){assert.equal(this.maintenance,undefined);},
  toolStore:{async install(kind){assert.equal(engine.maintenance,true);installs.push(kind);if(kind==='ffmpeg')throw Error('fixture');}}};
 const service=new UpdateService({engine,download:downloadFixture(async()=>binary)});
 service.dailyCheck=async options=>{
  assert.deepEqual(options,{force:true});
  return {results:[{kind:'yt-dlp',available:true,error:'unavailable'},{kind:'ffmpeg',available:true},{kind:'node',available:true}]};
 };
 service.check=async kind=>({kind,available:true,latest:'1.0.0',url:'fixture',sha256:digest(binary)});
 assert.match((await service.installAll()).message,/Could not update ffmpeg/);
 assert.deepEqual(installs,['ffmpeg','node']);
 assert.deepEqual(statuses,['Updating ffmpeg (1/2)…','Updating node (2/2)…']);
 assert.equal(engine.toolStatus,null);assert.equal(engine.maintenance,false);
 engine.assertIdleForUpdate=()=>{throw Error('Download active');};
 await assert.rejects(service.installAll(),/Download active/);
 assert.equal(installs.length,2);
});

test('verified installers launch silently and are detached only after Windows starts them',async()=>{
 const installer=path.join(os.tmpdir(),'TurboSave Setup.exe');
 let detached=false;
 await launchAppInstaller(installer,(file,args,options)=>{
  assert.equal(file,installer);assert.deepEqual(args,['/S','/RELAUNCH']);
  assert.deepEqual(options,{detached:true,stdio:'ignore',shell:false,windowsHide:true});
  const child=new EventEmitter();child.unref=()=>{detached=true;};
  queueMicrotask(()=>child.emit('spawn'));
  return child;
 });
 assert.equal(detached,true);
 await assert.rejects(launchAppInstaller(installer,()=>{
  const child=new EventEmitter();
  queueMicrotask(()=>child.emit('error',Error('launch failed')));
  return child;
 }),/launch failed/);
});

test('app update discovery follows canonical GitHub pagination past one hundred Android releases',async()=>{
  const root='https://api.github.com/repos/'+desktopRepo+'/releases';
  const requests=[];
  const android=Array.from({length:100},(_,index)=>({tag_name:'android-v9.0.'+index,assets:[]}));
  const tag='desktop-v0.8.2',name='TurboSave-Desktop-0.8.2-setup.exe';
  const desktop={tag_name:tag,assets:[{name,size:20,browser_download_url:'https://github.com/'+desktopRepo+'/releases/download/'+tag+'/'+name}]};
  const read=async(url,{onLink})=>{
    requests.push(url);
    const page=requests.length;
    onLink('<https://api.github.com/repositories/1455128662/releases?per_page=100&page='+(page+1)+'>; rel="next"');
    return Buffer.from(JSON.stringify(page===3?[desktop]:android));
  };
  const updater=new UpdateService({engine:{},appVersion:'0.8.1',read});
  assert.equal((await updater.check('app')).latest,'0.8.2');
  assert.deepEqual(requests,[root+'?per_page=100',root+'?per_page=100&page=2',root+'?per_page=100&page=3']);
});
