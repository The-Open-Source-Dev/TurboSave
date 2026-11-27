import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {UpdateService,newer,checksumFor,githubBytes,desktopRepo} from '../src/updates.mjs';
import manifest from '../build-resources/engines-manifest.json' with {type:'json'};
import {mkdtemp,writeFile} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';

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

test('first-launch setup uses pinned providers, retries a missing pair and keeps healthy tools',async()=>{
  const {yt,ff,node}=manifest.publishers;
  const visited=[];
  let offline=true;
  const engine={versions:{'yt-dlp':yt.version,ffmpeg:'ffmpeg version 8.0',ffprobe:'Not available',node:node.version},
    assertIdleForUpdate(){},changed(){},pump(){},
    toolStore:{async install(kind,bytes,record){
      assert.equal(kind,'ffmpeg');
      assert.deepEqual(record,ff);
      assert.equal(bytes.toString(),'test archive');
      engine.versions.ffmpeg='ffmpeg version '+ff.version;
      engine.versions.ffprobe='ffprobe version '+ff.version;
    }}};
  const service=new UpdateService({engine,read:async url=>{
    visited.push(url);
    if(offline)throw Error('offline');
    return Buffer.from('test archive');
  }});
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
 const info=await service.check('app');assert.equal(requested,`https://api.github.com/repos/${desktopRepo}/releases?per_page=30`);assert.equal(info.available,true);assert.equal(info.latest,'0.8.0-beta.7');assert.equal(info.releaseUrl,`https://github.com/${desktopRepo}/releases/tag/desktop-v0.8.0-beta.7`);
 releases[4].assets[0].browser_download_url='https://evil.example/setup.exe';assert.equal((await service.check('app')).available,false);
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
test('official engine update is checksum-verified before it can be installed',async()=>{
 const binary=Buffer.from('MZverified fixture'),hash=createHash('sha256').update(binary).digest('hex'),visits=[];let installed=false;
 const engine={settings:{},versions:{'yt-dlp':'2026.10.25'},assertIdleForUpdate(){},changed(){},pump(){},async installDownloader(bytes,version,digest){assert.deepEqual(bytes,binary);assert.equal(version,'2026.10.26');assert.equal(digest,hash);installed=true;}};
 const read=async url=>{visits.push(url);return url.includes('api.github.com')?Buffer.from(JSON.stringify({tag_name:'2026.10.26'})):url.endsWith('SHA2-256SUMS')?Buffer.from(`${hash}  yt-dlp.exe`):binary;};
 const service=new UpdateService({engine,appVersion:'0.5.0',read});assert.equal((await service.installDownloader()).installed,true);assert.equal(installed,true);assert.ok(visits.every(url=>url.startsWith('https://api.github.com/repos/yt-dlp/yt-dlp/')||url.startsWith('https://github.com/yt-dlp/yt-dlp/releases/download/')));assert.equal(engine.maintenance,false);
 installed=false;const tampered=new UpdateService({engine,appVersion:'0.5.0',read:async url=>url.endsWith('yt-dlp.exe')?Buffer.from('MZtampered'):read(url)});await assert.rejects(()=>tampered.installDownloader(),/verification failed/);assert.equal(installed,false);assert.equal(engine.maintenance,false);
});
