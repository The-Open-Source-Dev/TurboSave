// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';import {fileURLToPath} from 'node:url';import {extractFile} from '@electron/asar';
import {getCurrentFuseWire,FuseV1Options} from '@electron/fuses';import {fileHash} from '../src/duplicates.mjs';
import {runPackagedCheck,verifyEngineFreePackage,verifyManagedSetup,withManagedTestProfile} from './packaged-engines.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),directory=path.join(process.env.LOCALAPPDATA,'Programs/TurboSave Desktop Self Test'),exe=path.join(directory,'TurboSave Desktop.exe'),pkg=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
const installedAsar=path.join(directory,'resources/app.asar'),metadata=JSON.parse(extractFile(installedAsar,'package.json').toString('utf8'));
assert.equal(metadata.version,pkg.version);
assert.equal(metadata.turbosavePackagedSelfTests,true,'This check requires the installed opt-in self-test build');
let profileFilesPreserved=0;
if(process.env.TURBOSAVE_SECURITY_BACKUP){const backup=JSON.parse(await readFile(path.join(process.env.TURBOSAVE_SECURITY_BACKUP,'upgrade.json'),'utf8'));for(const entry of backup.files){assert.equal((await fileHash(path.join(backup.profile,entry.name))).toUpperCase(),entry.sha256.toUpperCase());profileFilesPreserved++;}}
const testPackage=path.join(root,'artifacts/windows-self-test/win-unpacked');
assert.equal(await fileHash(installedAsar),await fileHash(path.join(testPackage,'resources/app.asar')));assert.equal(await fileHash(exe),await fileHash(path.join(testPackage,'TurboSave Desktop.exe')));
await verifyEngineFreePackage(directory,JSON.parse(await readFile(path.join(root,'engines.lock.json'),'utf8')));
const wire=await getCurrentFuseWire(exe);assert.equal(wire[FuseV1Options.RunAsNode],48);assert.equal(wire[FuseV1Options.EnableEmbeddedAsarIntegrityValidation],49);assert.equal(wire[FuseV1Options.OnlyLoadAppFromAsar],49);
const ipc=await withManagedTestProfile(async(profile,env)=>{
  await verifyManagedSetup(exe,profile,env,pkg.version);
  const checked=await runPackagedCheck(exe,'--ipc-self-test',path.join(profile,'ipc.json'),env);
  assert.ok(checked.report?.ok,checked.report?.error||checked.output);
  assert.equal(checked.report.version,pkg.version);assert.equal(checked.report.packaged,true);
  return checked.report;
});
await writeFile(path.join(root,'artifacts/installed-security-ipc.json'),JSON.stringify(ipc,null,2));
const result={version:pkg.version,ok:true,installedSourceMatches:true,installedExecutableMatches:true,managedSetupVerified:true,productionFusesVerified:true,profileFilesPreserved,ipcChecks:ipc.tests.length,engineHashChecks:ipc.engineHashChecks,normalProfileUsedForTests:false,runtimeSha256:await fileHash(exe)};
await writeFile(path.join(root,'artifacts/installed-security-upgrade.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
