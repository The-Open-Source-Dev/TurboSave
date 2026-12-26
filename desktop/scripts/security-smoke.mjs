// SPDX-License-Identifier: GPL-3.0-only
// Mutates only an isolated copy, never the installed application or user profile.
import assert from 'node:assert/strict';
import {cp,mkdir,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';import {createHash} from 'node:crypto';
import path from 'node:path';import {fileURLToPath} from 'node:url';
import {getCurrentFuseWire,FuseV1Options} from '@electron/fuses';
import {NtExecutable,NtExecutableResource} from 'resedit';import {getRawHeader,extractFile,listPackage} from '@electron/asar';
import {runPackagedCheck,verifyEngineFreePackage,verifyManagedSetup,withManagedTestProfile} from './packaged-engines.mjs';
const staticOnly=process.argv.includes('--static-only');
const root=fileURLToPath(new URL('..',import.meta.url)),original=path.join(root,staticOnly?'release/win-unpacked':'artifacts/windows-self-test/win-unpacked'),exe=path.join(original,'TurboSave Desktop.exe'),checks=[];
const wire=await getCurrentFuseWire(exe);
// Fuse wire states are ASCII '0' and '1'.
for(const [option,expected]of [[FuseV1Options.RunAsNode,48],[FuseV1Options.EnableNodeOptionsEnvironmentVariable,48],[FuseV1Options.EnableNodeCliInspectArguments,48],[FuseV1Options.EnableEmbeddedAsarIntegrityValidation,49],[FuseV1Options.OnlyLoadAppFromAsar,49]])assert.equal(wire[option],expected,'Unexpected production fuse '+option);
checks.push({name:'Production fuses disable Node/debug injection and enforce ASAR integrity',passed:true});
const executableBytes=await readFile(exe),runtimeSha256=createHash('sha256').update(executableBytes).digest('hex'),executable=NtExecutable.from(executableBytes),resources=NtExecutableResource.from(executable),entry=resources.entries.find(item=>String(item.type).toUpperCase()==='INTEGRITY'&&String(item.id).toUpperCase()==='ELECTRONASAR');assert.ok(entry,'Missing integrity resource');
const integrity=JSON.parse(Buffer.from(entry.bin).toString('utf8')),asar=path.join(original,'resources/app.asar');
assert.equal(integrity[0].value,createHash('sha256').update(getRawHeader(asar).headerString).digest('hex'));checks.push({name:'Executable pins the matching ASAR header hash',passed:true});
const packagedMetadata=JSON.parse(extractFile(asar,'package.json').toString('utf8'));
await verifyEngineFreePackage(original,JSON.parse(await readFile(path.join(root,'engines.lock.json'),'utf8')));
checks.push({name:'Engine-free package contains the pinned managed-tool publishers',passed:true});
if(staticOnly){
  assert.equal(packagedMetadata.turbosavePackagedSelfTests,undefined,'Test opt-in must not ship');
  assert.equal(listPackage(asar).some(file=>file.endsWith('-selftest.mjs')),false,'Test harnesses must not ship');
  for(const check of checks)console.log(check.name);
  console.log('Runtime checks are handled by the packaged Windows test.');
}else{
assert.equal(packagedMetadata.turbosavePackagedSelfTests,true,'Build with npm run build:self-test before running runtime checks');
await mkdir(path.join(root,'artifacts'),{recursive:true});const dir=await mkdtemp(path.join(root,'artifacts/security-runtime-'));
try{
  const {version}=packagedMetadata;
  await withManagedTestProfile(async(profile,env)=>{
    await verifyManagedSetup(exe,profile,env,version);
    const injected=await runPackagedCheck(exe,'--ipc-self-test',path.join(dir,'injection.json'),{...env,ELECTRON_RUN_AS_NODE:'1',NODE_OPTIONS:'--invalid-turbosave-injection-flag'});
    assert.equal(injected.report?.ok,true,injected.report?.error||injected.output);assert.equal(injected.report.packaged,true);
    checks.push({name:'Packaged app ignores Node environment injection and completes real renderer IPC checks',passed:true});
    const state=JSON.parse(await readFile(path.join(profile,'tools-state.json'),'utf8'));
    assert.match(state.ffmpeg?.folder||'',/^ffmpeg-[\w.+-]+$/);
    await writeFile(path.join(profile,'managed-tools',state.ffmpeg.folder,'ffprobe.exe'),'Incomplete fixture');
    const tampered=await runPackagedCheck(exe,'--ipc-self-test',path.join(dir,'bad-engine.json'),env);
    assert.equal(tampered.report?.ok,false,tampered.output);assert.equal(tampered.report.engines?.ffprobe,'Not available');
    checks.push({name:'A damaged managed FFprobe is rejected in the actual packaged runtime',passed:true});
    const copy=path.join(dir,'app');await cp(original,copy,{recursive:true});
    const copiedAsar=path.join(copy,'resources/app.asar'),archiveBytes=await readFile(copiedAsar),engineBytes=extractFile(copiedAsar,path.join('src','engine.mjs')),offset=archiveBytes.indexOf(engineBytes);assert.ok(offset>0);archiveBytes[offset+20]^=1;await writeFile(copiedAsar,archiveBytes);
    const altered=await runPackagedCheck(path.join(copy,'TurboSave Desktop.exe'),'--ipc-self-test',path.join(dir,'bad-asar.json'),env);
    assert.notEqual(altered.exit,0);assert.equal(altered.report,null);assert.match(altered.output,/integrity|hash mismatch/i);
    checks.push({name:'Modified application code terminates before producing a successful IPC report',passed:true});
  });
  const result={ok:true,packaged:true,version,runtimeSha256,tests:checks};await writeFile(path.join(root,'artifacts/packaged-security.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
}
