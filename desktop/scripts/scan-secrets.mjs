// SPDX-License-Identifier: GPL-3.0-only
import {execFileSync} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {lstat} from 'node:fs/promises';
import path from 'node:path';
const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).replace(/\r?\n$/,'');
const files=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{cwd:root,encoding:'utf8',maxBuffer:10_000_000}).split('\0').filter(Boolean);
const patterns=[/-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/,/\bgh[pousr]_[A-Za-z0-9]{36,}\b/,/\bgithub_pat_[A-Za-z0-9_]{60,}\b/,/\bAKIA[A-Z0-9]{16}\b/];
const missing=error=>error.code==='ENOENT'||error.code==='ENOTDIR';
async function containsCredential(file){
  let tail='',found=false;
  for await(const bytes of createReadStream(file)){
    if(bytes.includes(0))return false;
    const sample=tail+bytes.toString('latin1');
    found||=patterns.some(pattern=>pattern.test(sample));
    tail=sample.slice(-256);
  }
  return found;
}
let failed=false;
for(const file of new Set(files)){
  const fullPath=path.join(root,file);
  try{
    const entry=await lstat(fullPath);
    if(/\.(?:pfx|p12|key|pem|jks|keystore)$/i.test(file)||/^(?:key|release)\.properties$/i.test(path.basename(file))){
      console.error('Private credential file must not be tracked: '+file);failed=true;continue;
    }
    if(entry.isFile()&&await containsCredential(fullPath)){
      console.error('Possible credential detected in '+file+' (value withheld).');failed=true;
    }
  }catch(error){if(missing(error))continue;throw error;}
}
if(failed)process.exitCode=1;else console.log('Secret scan passed (high-confidence patterns; not a guarantee).');
