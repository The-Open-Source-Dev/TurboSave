// SPDX-License-Identifier: GPL-3.0-only
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,lstat,realpath,readdir,rm} from 'node:fs/promises';
import path from 'node:path';
import {windowsSystemTool} from './system-tools.mjs';
import {artifactSource,transferArtifact} from './update-artifact.mjs';
const names={ffmpeg:['ffmpeg','ffprobe'],node:['node']};
const quote=value=>"'"+value.replaceAll("'","''")+"'";
const managedName=/^(?:ffmpeg|node)-[\w.+-]{1,80}-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export async function engineDirectory(stateDir,name,create=false){
  const directory=path.join(stateDir,name);
  if(create)await mkdir(directory,{recursive:true});
  const details=await lstat(directory);
  if(!details.isDirectory()||details.isSymbolicLink()||await realpath(directory)!==path.join(await realpath(stateDir),name)){
    throw Error('The app’s engine folder is redirected.');
  }
  return directory;
}

export class ToolStore{
  constructor(engine){this.engine=engine;this.records={};this.protectedRecords={};}
  async restore(){
    const e=this.engine;let saved,base;
    try{base=await engineDirectory(e.stateDir,'managed-tools');}
    catch(error){if(error.code!=='ENOENT')e.engineUpdateWarning='The saved tool folder could not be verified.';return;}
    try{saved=JSON.parse(await readFile(path.join(e.stateDir,'tools-state.json'),'utf8'));}
    catch(error){if(error.code!=='ENOENT'){e.engineUpdateWarning='The saved tool records could not be read.';return;}saved={};}
    if(!saved||typeof saved!=='object'||Array.isArray(saved)){e.engineUpdateWarning='The saved tool records could not be read.';return;}
    for(const kind of Object.keys(names))try{
      const record=saved[kind];if(!record||record.enabled===false)continue;
      if(typeof record.folder!=='string'||!/^\w[\w.+-]{0,125}$/.test(record.folder))throw Error();
      // Keep the saved selection through failed verification, without activating it.
      this.protectedRecords[kind]=record;
      if(!Array.isArray(record.files))throw Error();
      const dir=path.join(base,record.folder),dirInfo=await lstat(dir);if(!dirInfo.isDirectory()||dirInfo.isSymbolicLink())throw Error();
      for(const name of names[kind]){
        const expected=record.files.find(f=>f.name===name),file=path.join(dir,name+'.exe'),info=await lstat(file);
        if(!expected||!info.isFile()||info.isSymbolicLink()||info.size>200_000_000||!/^[a-f0-9]{64}$/.test(expected.sha256))throw Error();
        e.verifier.register(file,expected.sha256);await e.verifier.verify(file);
      }
      this.records[kind]=record;delete this.protectedRecords[kind];for(const name of names[kind])e.toolOverrides[name]=path.join(dir,name+'.exe');
    }catch{e.engineUpdateWarning='A saved tool failed verification.';}
    await this.prune();
  }
  async prune(){
    const keep=new Set([...Object.values(this.records),...Object.values(this.protectedRecords)].filter(record=>record.enabled!==false).map(record=>record.folder));
    const activeFolders=new Set(Object.values(this.engine.toolOverrides).map(file=>path.dirname(file)));
    try{
      const directory=await engineDirectory(this.engine.stateDir,'managed-tools');
      for(const entry of await readdir(directory,{withFileTypes:true})){
        if(entry.isDirectory()&&managedName.test(entry.name)&&!keep.has(entry.name)&&!activeFolders.has(path.join(directory,entry.name))){
          await rm(path.join(directory,entry.name),{recursive:true,force:true}).catch(()=>{});
        }
      }
    }catch{/* Cleanup is best effort. Active engines remain usable. */}
  }
  async install(kind,source,{version,sha256}){
    if(!names[kind]||!/^[\w.+-]{1,80}$/.test(version))throw Error('Tool archive verification failed.');
    const e=this.engine,folder=kind+'-'+version+'-'+randomUUID();
    const dir=path.join(await engineDirectory(e.stateDir,'managed-tools',true),folder);
    await mkdir(dir);const archive=path.join(dir,'verified.zip');let installed=false;
    try{
      const zipped=await transferArtifact(artifactSource(source),archive,{limit:300_000_000});
      if(zipped.sha256!==sha256)throw Error('Tool archive verification failed.');
      const extracts=names[kind].map(name=>`$entry=@($zip.Entries|Where-Object {$_.FullName.EndsWith(${quote('/'+(kind==='ffmpeg'?'bin/':'')+name+'.exe')})});if($entry.Count -ne 1 -or $entry[0].Length -gt 200000000){throw 'Unexpected archive content'};[IO.Compression.ZipFileExtensions]::ExtractToFile($entry[0],${quote(path.join(dir,name+'.exe'))},$false);`).join('');
      await e.run(windowsSystemTool('powershell'),['-NoProfile','-NonInteractive','-Command',`$ErrorActionPreference='Stop';Add-Type -AssemblyName System.IO.Compression.FileSystem;$zip=[IO.Compression.ZipFile]::OpenRead(${quote(archive)});try{${extracts}}finally{$zip.Dispose()}`],{timeout:60_000});
      const files=[];
      for(const name of names[kind]){
        const file=path.join(dir,name+'.exe'),data=await transferArtifact(artifactSource(file),null,{limit:200_000_000});
        if(data.magic!=='MZ')throw Error('The archive did not contain a Windows executable.');
        const digest=data.sha256;e.verifier.register(file,digest,{size:data.bytes});await e.verifier.verify(file);
        const reported=(await e.run(file,[kind==='node'?'--version':'-version'],{timeout:20_000})).trim().split(/\r?\n/)[0];
        if(kind==='node'?!reported.startsWith(version):!reported.startsWith(`${name} version ${version}`))throw Error('The downloaded tool reported a different version.');
        files.push({name,sha256:digest,version:reported.slice(0,120)});
      }
      const record={enabled:true,folder,version,files};
      const previous=this.records[kind];this.records[kind]=record;try{await this.save();}catch(error){if(previous)this.records[kind]=previous;else delete this.records[kind];throw error;}
      delete this.protectedRecords[kind];
      for(const file of files){e.toolOverrides[file.name]=path.join(dir,file.name+'.exe');e.versions[file.name]=file.version;}
      installed=true;
    }finally{
      await rm(archive,{force:true}).catch(()=>{});
      if(!installed)try{await rm(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100});}
      catch{e.engineUpdateWarning='An incomplete engine update folder could not be removed. Restart TurboSave and retry repair.';e.changed();}
    }
    await this.prune();
  }
  async save(records=this.records){const file=path.join(this.engine.stateDir,'tools-state.json');await writeFile(file+'.tmp',JSON.stringify({...this.protectedRecords,...records}),{mode:0o600});await rename(file+'.tmp',file);}
  async rollback(kind){
    if(!names[kind])throw Error('Unknown engine.');const e=this.engine;const versions={};
    for(const name of names[kind])versions[name]=(await e.run(path.join(e.toolsDir,'bin',name+'.exe'),[kind==='node'?'--version':'-version'],{timeout:20_000})).trim().split(/\r?\n/)[0].slice(0,120);
    const record={enabled:false};await this.save({...this.records,[kind]:record});
    this.records[kind]=record;delete this.protectedRecords[kind];
    for(const name of names[kind]){delete e.toolOverrides[name];e.versions[name]=versions[name];}
  }
}
