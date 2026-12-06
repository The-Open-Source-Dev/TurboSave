// SPDX-License-Identifier: GPL-3.0-only
import {lstat,readdir,realpath,rmdir,unlink} from 'node:fs/promises';
import path from 'node:path';

const stagingName=/^app-update-[A-Za-z0-9]{6}$/;
const installerName=/^TurboSave-Desktop-\d+\.\d+\.\d+(?:-beta\.\d+)?-setup\.exe$/;
const oneDay=24*60*60*1000;

export async function cleanupInstallerDirectory(stateDir,name,{before=Infinity}={}){
  if(!stagingName.test(name))return;
  const base=await lstat(stateDir);
  if(!base.isDirectory()||base.isSymbolicLink())return;
  const root=await realpath(stateDir),directory=path.join(root,name);
  const entry=await lstat(directory);
  if(!entry.isDirectory()||entry.isSymbolicLink()||entry.mtimeMs>=before||await realpath(directory)!==directory)return;
  const files=await readdir(directory,{withFileTypes:true});
  if(files.length>1||files.some(file=>!file.isFile()||!installerName.test(file.name)))return;
  // An update stages at most one installer. Avoid recursive deletion of unknown contents.
  if(files.length)await unlink(path.join(directory,files[0].name));
  await rmdir(directory);
}

export async function cleanupStaleInstallers(stateDir){
  const names=await readdir(stateDir).catch(()=>[]);
  const before=Date.now()-oneDay;
  for(const name of names)await cleanupInstallerDirectory(stateDir,name,{before}).catch(()=>{});
}
