import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {APP_ID,APP_NAME,appIdFor,isBrandedStartShortcut,isLegacyDevShortcut,taskbarDetails} from '../src/branding.mjs';

test('development and packaged taskbar identities use separate IDs and correct relaunch icons',()=>{
  const executable=path.resolve('release/win-unpacked/TurboSave Desktop.exe');
  const iconPath=path.resolve('build-resources/icon.ico');
  assert.equal(appIdFor(true),APP_ID);
  assert.equal(appIdFor(false),'org.turbosave.desktop.dev');
  assert.deepEqual(taskbarDetails({executable}),{
    appId:APP_ID,appIconPath:executable,appIconIndex:0,relaunchCommand:`"${executable}"`,relaunchDisplayName:APP_NAME
  });
  const development=taskbarDetails({executable,iconPath,isPackaged:false});
  assert.equal(development.appId,'org.turbosave.desktop.dev');
  assert.equal(development.appIconPath,iconPath);
  const portable=path.resolve('release/TurboSave-Desktop-portable.exe');
  assert.equal(taskbarDetails({executable:portable}).appIconPath,portable);
  for(const value of ['relative.exe','C:\\bad"app.exe',undefined])assert.throws(()=>taskbarDetails({executable:value,iconPath}));
});

test('Windows receives the ICO path and keeps window, relaunch and tray branding distinct',async()=>{
  const read=name=>readFile(new URL(name,import.meta.url),'utf8');
  const pkg=JSON.parse(await read('../package.json'));
  const main=await read('../src/main.mjs');
  assert.ok(pkg.build.extraResources.some(item=>item.from==='build-resources/icon.ico'&&item.to==='branding/turbosave.ico'));
  assert.match(main,/setAppUserModelId\(appIdFor\(app\.isPackaged\)\)/);
  assert.match(main,/const windowIcon=process\.platform==='win32'\?windowIconPath:brandIcon/);
  assert.match(main,/taskbarIconPath=app\.isPackaged\?relaunchExecutable:windowIconPath/);
  assert.match(main,/icon:windowIcon,show:false/);
  assert.match(main,/window\.setIcon\(windowIcon\)/);
  assert.match(main,/window\.setAppDetails\(windowsBranding\)/);
  assert.match(main,/new Tray\(brandIcon\)/);
});

test('installed taskbar branding can resolve through the matching Start Menu shortcut',()=>{
  const executable=path.resolve('release/win-unpacked/TurboSave Desktop.exe');
  const shortcut={target:executable,icon:executable,iconIndex:0,appUserModelId:APP_ID};
  assert.equal(isBrandedStartShortcut(shortcut,executable),true);
  assert.equal(isBrandedStartShortcut({...shortcut,iconIndex:1},executable),false);
  assert.equal(isBrandedStartShortcut({...shortcut,target:path.resolve('electron.exe')},executable),false);
  assert.equal(isBrandedStartShortcut({...shortcut,appUserModelId:APP_ID+'.dev'},executable),false);
  assert.deepEqual(taskbarDetails({executable,useStartMenuShortcut:true}),{appId:APP_ID});
  assert.equal(taskbarDetails({executable}).appIconPath,executable);
});

test('only the legacy Electron shortcut carrying the installed TurboSave ID is migrated',()=>{
  const target=path.resolve('node_modules/electron/dist/electron.exe');
  assert.equal(isLegacyDevShortcut({target,appUserModelId:APP_ID}),true);
  assert.equal(isLegacyDevShortcut({target,appUserModelId:appIdFor(false)}),false);
  assert.equal(isLegacyDevShortcut({target,appUserModelId:'another.app'}),false);
  assert.equal(isLegacyDevShortcut({target:path.resolve('TurboSave Desktop.exe'),appUserModelId:APP_ID}),false);
  assert.equal(isLegacyDevShortcut(null),false);
});

test('NSIS repairs a missing branded Start Menu link before its silent relaunch hook',async()=>{
  const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  const installer=await readFile(new URL('../build-resources/installer.nsh',import.meta.url),'utf8');
  assert.equal(pkg.build.nsis.createStartMenuShortcut,true);
  assert.equal(pkg.build.nsis.createDesktopShortcut,true);
  assert.equal(pkg.build.nsis.shortcutName,APP_NAME);
  const missing=installer.indexOf('${IfNot} ${FileExists} "$newStartMenuLink"');
  const create=installer.indexOf('CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0');
  const identity=installer.indexOf('WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"');
  const relaunch=installer.indexOf('${StdUtils.ExecShellAsUser}');
  const silent=installer.indexOf('${If} ${Silent}');
  const explicit=installer.indexOf('${GetOptions} $R0 "/RELAUNCH" $R1');
  assert.ok(missing>=0&&missing<create&&create<identity&&identity<silent&&silent<explicit&&explicit<relaunch);
  assert.ok(installer.includes('!define isForceRun `0 == 1`'));
});

test('ICO small frames are uncompressed BGRA DIBs and its 256px frame is PNG',async()=>{
  const ico=await readFile(new URL('../build-resources/icon.ico',import.meta.url));
  const sizes=[16,24,32,48,64,128,256];
  assert.equal(ico.readUInt16LE(2),1);
  assert.equal(ico.readUInt16LE(4),sizes.length);
  for(const [i,size] of sizes.entries()){
    const entry=6+i*16;
    const frame=ico.readUInt32LE(entry+12);
    assert.equal(ico[entry]||256,size);
    assert.equal(ico[entry+1]||256,size);
    if(size===256){
      assert.equal(ico.subarray(frame,frame+8).toString('hex'),'89504e470d0a1a0a');
      continue;
    }
    assert.equal(ico.readUInt32LE(frame),40);
    assert.equal(ico.readInt32LE(frame+4),size);
    assert.equal(ico.readInt32LE(frame+8),size*2);
    assert.equal(ico.readUInt16LE(frame+14),32);
    assert.equal(ico.readUInt32LE(frame+16),0);
    assert.equal(ico.readUInt32LE(entry+8),40+size*size*4+Math.ceil(size/32)*4*size);
  }
});
