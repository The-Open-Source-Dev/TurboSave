// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readdir,rm,symlink,utimes,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {cleanupInstallerDirectory,cleanupStaleInstallers} from '../src/installer-staging.mjs';

test('startup removes only stale installer staging and failed launches remove fresh staging',async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'turbosave-update-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const installer='TurboSave-Desktop-0.8.0-beta.9-setup.exe';
  const fixtures=[
    ['app-update-old001',installer,true],
    ['app-update-new001',installer,false],
    ['app-update-old002','keep.txt',true],
    ['unrelated-dir',installer,true],
  ];
  const old=new Date(Date.now()-2*24*60*60*1000);
  for(const [name,file,stale] of fixtures){
    const directory=path.join(root,name);
    await mkdir(directory);
    await writeFile(path.join(directory,file),'fixture');
    if(stale)await utimes(directory,old,old);
  }
  await symlink(path.join(root,'unrelated-dir'),path.join(root,'app-update-link01'),'junction');

  await cleanupStaleInstallers(root);
  assert.deepEqual((await readdir(root)).sort(),['app-update-link01','app-update-new001','app-update-old002','unrelated-dir']);
  assert.deepEqual(await readdir(path.join(root,'unrelated-dir')),[installer]);

  await cleanupInstallerDirectory(root,'app-update-new001');
  assert.deepEqual((await readdir(root)).sort(),['app-update-link01','app-update-old002','unrelated-dir']);
});
