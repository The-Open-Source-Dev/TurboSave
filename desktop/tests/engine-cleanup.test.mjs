// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {access,mkdir,mkdtemp,readFile,readdir,rm,symlink,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {LocalEngine} from '../src/engine.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function fixture(t){
  const root=await mkdtemp(path.join(os.tmpdir(),'turbosave-engine-cleanup-'));
  const engine=new LocalEngine({stateDir:root,toolsDir:root,downloadsDir:root});
  engine.versions={};
  t.after(()=>rm(root,{recursive:true,force:true}));
  return {root,engine};
}

test('tool replacement cleans the previous directory only after committing the new record',async t=>{
  const {root,engine}=await fixture(t);
  const base=path.join(root,'managed-tools'),folder='node-v24.1.0-'+randomUUID();
  const previous=path.join(base,folder),store=engine.toolStore;
  await mkdir(previous,{recursive:true});
  await writeFile(path.join(previous,'node.exe'),'MZ previous version');
  store.records.node={enabled:true,folder,version:'v24.1.0'};
  const archive=Buffer.from('synthetic archive');
  const version='v24.2.0';
  engine.run=async(file)=>{
    if(path.basename(file).toLowerCase()==='powershell.exe'){
      const target=(await readdir(base)).find(name=>name.startsWith('node-'+version+'-'));
      await writeFile(path.join(base,target,'node.exe'),'MZ replacement version');
    }else return version;
  };
  const save=store.save.bind(store);
  store.save=async()=>{await access(previous);throw Error('save interrupted');};
  await assert.rejects(store.install('node',archive,{version,sha256:hash(archive)}),/save interrupted/);
  assert.deepEqual(await readdir(base),[folder]);
  store.save=async()=>{await access(previous);await save();};
  await store.install('node',archive,{version,sha256:hash(archive)});
  assert.deepEqual(await readdir(base),[store.records.node.folder]);
  assert.equal(JSON.parse(await readFile(path.join(root,'tools-state.json'),'utf8')).node.folder,store.records.node.folder);
  assert.match(await readFile(engine.tool('node'),'utf8'),/replacement/);
});

test('startup prunes owned orphan and disabled engine folders and preserves junction targets',async t=>{
  const {root,engine}=await fixture(t);
  const base=path.join(root,'managed-tools'),outside=path.join(root,'outside');
  const keep='node-v24.2.0-'+randomUUID(),orphan='node-v24.1.0-'+randomUUID();
  const disabled='ffmpeg-9.1-'+randomUUID(),junction='ffmpeg-8.0-'+randomUUID();
  for(const dir of [outside,...[keep,orphan,disabled,'other-files'].map(name=>path.join(base,name))])await mkdir(dir,{recursive:true});
  const bytes=Buffer.from('MZ active');
  await writeFile(path.join(base,keep,'node.exe'),bytes);
  await writeFile(path.join(outside,'preserve.txt'),'outside the engine folder');
  await symlink(outside,path.join(base,junction),process.platform==='win32'?'junction':'dir');
  await writeFile(path.join(root,'tools-state.json'),JSON.stringify({
    node:{enabled:true,folder:keep,files:[{name:'node',sha256:hash(bytes)}]},
    ffmpeg:{enabled:false,folder:disabled},
  }));
  await engine.toolStore.restore();
  assert.deepEqual((await readdir(base)).sort(),[keep,junction,'other-files'].sort());
  await access(path.join(outside,'preserve.txt'));
  assert.equal(engine.tool('node'),path.join(base,keep,'node.exe'));
});

test('downloader installation and startup keep the verified active binary and prune only obsolete copies',async t=>{
  const {root,engine}=await fixture(t);
  const dir=path.join(root,'engine-updates'),old='yt-dlp-2026.12.01.exe',keep='yt-dlp-2026.12.06.exe';
  await mkdir(dir);
  await writeFile(path.join(dir,old),'MZ old');
  await writeFile(path.join(dir,'notes.txt'),'Keep user files.');
  const bytes=Buffer.from('MZ new version');
  engine.run=async()=>{await access(path.join(dir,old));return '2026.12.06';};
  await engine.installDownloader(bytes,'2026.12.06',hash(bytes));
  assert.deepEqual((await readdir(dir)).sort(),['notes.txt',keep]);
  assert.equal(engine.ytOverride,path.join(dir,keep));
  await writeFile(path.join(dir,old),'MZ stale file left by an earlier app');
  const restarted=new LocalEngine({stateDir:root,toolsDir:root,downloadsDir:root});
  await restarted.loadDownloader();
  assert.deepEqual((await readdir(dir)).sort(),['notes.txt',keep]);
  assert.equal(restarted.ytOverride,path.join(dir,keep));
});
