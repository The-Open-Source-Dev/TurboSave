// Final local release inventory. Verifies packaged source and managed engine pins.
import {readFile,writeFile,readdir,mkdir,copyFile,stat} from 'node:fs/promises';import {createHash} from 'node:crypto';import path from 'node:path';import {fileURLToPath} from 'node:url';import * as asar from '@electron/asar';
import {isDeepStrictEqual} from 'node:util';
import {verifyEngineFreePackage} from './packaged-engines.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),pkg=JSON.parse(await readFile(path.join(root,'package.json'),'utf8')),release=path.join(root,'release'),artifacts=path.join(root,'artifacts'),archive=path.join(release,'win-unpacked/resources/app.asar');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),walk=async dir=>{const files=[];for(const entry of await readdir(path.join(root,dir),{withFileTypes:true})){const name=path.join(dir,entry.name);if(entry.isDirectory())files.push(...await walk(name));else files.push(name);}return files;};
const portableStamp=(await stat(path.join(release,`TurboSave-Desktop-${pkg.version}-portable.exe`))).mtimeMs,verification=[];
for(const name of ['packaged-beta','packaged-details','packaged-ipc','packaged-reliability','packaged-experience','packaged-security']){const file=path.join(artifacts,name+'.json'),report=JSON.parse(await readFile(file,'utf8'));if(!report.ok||!report.packaged||report.version!==pkg.version||(await stat(file)).mtimeMs<portableStamp)throw Error('Missing, stale or failed packaged verification: '+name);if(name==='packaged-security'&&report.runtimeSha256!==sha(await readFile(path.join(release,'win-unpacked/TurboSave Desktop.exe'))))throw Error('Security report is for a different executable.');verification.push({name,checks:report.tests.length});}
const files=[...await walk('src'),...await walk('ui'),'build-resources/icon.png','build-resources/icon.ico','build-resources/engines-manifest.json','build-resources/update-trust.json','LICENSE','THIRD_PARTY_NOTICES.md'];
for(const name of files){const source=await readFile(path.join(root,name)),packed=asar.extractFile(archive,path.normalize(name));if(!source.equals(packed))throw Error('Packaged source differs: '+name);}
// electron-builder intentionally removes development-only fields from package.json.
const productionManifest={...pkg};for(const name of ['scripts','devDependencies','build'])delete productionManifest[name];
if(!isDeepStrictEqual(JSON.parse(asar.extractFile(archive,'package.json').toString('utf8')),productionManifest))throw Error('Packaged application metadata differs.');
const publishers=JSON.parse(await readFile(path.join(root,'engines.lock.json'),'utf8'));
await verifyEngineFreePackage(path.join(release,'win-unpacked'),publishers);
const manifest={version:pkg.version,platform:'Windows 10/11 x64',signed:false,publishers,engineDelivery:'managed-download',binaries:[]};
await mkdir(artifacts,{recursive:true});await writeFile(path.join(release,`TurboSave-Desktop-${pkg.version}-engines.json`),JSON.stringify(manifest,null,2));await copyFile(path.join(root,'BETA_RELEASE.md'),path.join(release,`TurboSave-Desktop-${pkg.version}-release-notes.md`));
await copyFile(path.join(artifacts,`TurboSave-Desktop-${pkg.version}-source.zip`),path.join(release,`TurboSave-Desktop-${pkg.version}-source.zip`));
const names=[`TurboSave-Desktop-${pkg.version}-setup.exe`,`TurboSave-Desktop-${pkg.version}-portable.exe`,`TurboSave-Desktop-${pkg.version}-source.zip`,`TurboSave-Desktop-${pkg.version}-engines.json`,`TurboSave-Desktop-${pkg.version}-release-notes.md`],assets=[];
for(const name of names){const file=path.join(release,name);assets.push({name,bytes:(await stat(file)).size,sha256:sha(await readFile(file))});}
await writeFile(path.join(release,`TurboSave-Desktop-${pkg.version}-SHA256SUMS.txt`),assets.map(a=>`${a.sha256}  ${a.name}`).join('\n')+'\n');
const result={version:pkg.version,packagedFilesMatched:files.length,productionManifestMatched:true,engineFreePackageVerified:true,verification,assets,signed:false,publiclyPublished:false};await writeFile(path.join(artifacts,'release-'+pkg.version+'.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
