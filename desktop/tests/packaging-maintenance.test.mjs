import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {createPackageFromFiles} from '@electron/asar';
import {verifyEngineFreePackage} from '../scripts/packaged-engines.mjs';
import {fallbackFFmpegVersion,nodeReleaseChecksum,outsideDirectory} from '../scripts/publisher-settings.mjs';
import {windowsSystemTool} from '../src/system-tools.mjs';
import lock from '../engines.lock.json' with {type:'json'};
import pkg from '../package.json' with {type:'json'};

async function temp(t){
  const folder=await mkdtemp(path.join(os.tmpdir(),'turbosave-package-test-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  return folder;
}

test('engine-free packages verify embedded publisher pins and reject bundled executables',async t=>{
  const folder=await temp(t),source=path.join(folder,'source'),resources=path.join(folder,'resources');
  const pinsFolder=path.join(source,'build-resources');
  const pins=path.join(pinsFolder,'engines-manifest.json');
  await mkdir(pinsFolder,{recursive:true});await mkdir(resources);
  await writeFile(pins,JSON.stringify({publishers:lock}));
  await createPackageFromFiles(source,path.join(resources,'app.asar'),[pinsFolder,pins]);
  await verifyEngineFreePackage(folder,lock);
  await assert.rejects(verifyEngineFreePackage(folder,{...lock,yt:null}),/publisher pins differ/);
  await mkdir(path.join(resources,'tools','bin'),{recursive:true});
  await writeFile(path.join(resources,'tools','bin','ffprobe.exe'),'test fixture');
  await assert.rejects(verifyEngineFreePackage(folder,lock),/engine-free/);
});

test('Windows tool paths, release key boundaries and the lockless publisher settings stay aligned',async()=>{
  for(const name of ['curl','taskkill']){
    assert.equal(path.win32.isAbsolute(windowsSystemTool(name)),true);
    assert.match(windowsSystemTool(name),new RegExp('System32\\\\'+name+'\\.exe$','i'));
  }
  assert.equal(outsideDirectory('C:/src/TurboSave','D:/private/key',path.win32),true);
  assert.equal(outsideDirectory('C:/src/TurboSave','C:/src/key',path.win32),true);
  assert.equal(outsideDirectory('C:/src/TurboSave','c:/SRC/TurboSave/keys',path.win32),false);
  assert.equal(fallbackFFmpegVersion,lock.ff.version);
  assert.deepEqual(nodeReleaseChecksum(lock.node.sha256+'  '+path.posix.basename(lock.node.url)+'\r\n'),lock.node);
  assert.throws(()=>nodeReleaseChecksum('No Windows archive'),/Node.js publisher checksum missing/);
  const jsdom=JSON.parse(await readFile(new URL('../node_modules/jsdom/package.json',import.meta.url),'utf8'));
  assert.equal(pkg.engines.node,jsdom.engines.node);
});

test('shipped notices and update documentation match the configured publisher pins and key ID',async()=>{
  const notices=await readFile(new URL('../THIRD_PARTY_NOTICES.md',import.meta.url),'utf8');
  const security=await readFile(new URL('../SECURITY.md',import.meta.url),'utf8');
  const trust=JSON.parse(await readFile(new URL('../build-resources/update-trust.json',import.meta.url),'utf8'));
  for(const record of Object.values(lock)){
    assert.ok(notices.includes(record.version));
    assert.ok(notices.includes(record.source));
  }
  assert.ok(security.includes(trust.keys[0].id));
});

test('taskbar branding tolerates a shortcut missing from the Windows shell namespace',{skip:process.platform!=='win32'},()=>{
  const script=fileURLToPath(new URL('../scripts/check-taskbar-branding.ps1',import.meta.url)).replaceAll("'","''");
  const result=spawnSync(windowsSystemTool('powershell'),['-NoProfile','-NonInteractive','-Command',`
    $errors = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile('${script}', [ref]$null, [ref]$errors)
    if ($errors) { throw $errors[0] }
    $helper = $ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Get-ShortcutAppId'}, $true)
    . ([scriptblock]::Create($helper.Extent.Text))
    if ($null -ne (Get-ShortcutAppId $null)) { throw 'Missing item produced an ID' }
    $item = [pscustomobject]@{}
    $item | Add-Member ScriptMethod ExtendedProperty { param($name) if ($name -eq 'System.AppUserModel.ID') { 'TurboSave.Fixture' } }
    if ((Get-ShortcutAppId $item) -ne 'TurboSave.Fixture') { throw 'Shortcut ID was not read' }
  `],{encoding:'utf8',windowsHide:true});
  assert.equal(result.status,0,result.stderr);
});

test('the secret scan covers sibling folders and handles missing tracked files',async t=>{
  const folder=await temp(t),desktop=path.join(folder,'desktop'),android=path.join(folder,'android');
  await mkdir(desktop);await mkdir(android);
  const run=(exe,args,cwd=folder)=>spawnSync(exe,args,{cwd,encoding:'utf8',windowsHide:true});
  assert.equal(run('git',['init','-q']).status,0);
  const missing=path.join(android,'missing.txt');
  await writeFile(missing,'safe file');
  assert.equal(run('git',['add','android/missing.txt']).status,0);
  await rm(missing);
  const scanner=fileURLToPath(new URL('../scripts/scan-secrets.mjs',import.meta.url));
  assert.equal(run(process.execPath,[scanner],desktop).status,0);
  for(const name of ['release.properties','key.properties','private.pem','private.jks','private.keystore']){
    await writeFile(path.join(android,name),'credential fixture');
  }
  const token='gh'+'p_'+'A'.repeat(36);
  await writeFile(path.join(android,'config.txt'),' '.repeat(2_097_150)+token);
  const scanned=run(process.execPath,[scanner],desktop);
  assert.equal(scanned.status,1,scanned.stderr);
  for(const name of ['release.properties','key.properties','private.pem','private.jks','private.keystore','config.txt'])assert.ok(scanned.stderr.includes('android/'+name));
  assert.equal(scanned.stderr.includes(token),false);
});
