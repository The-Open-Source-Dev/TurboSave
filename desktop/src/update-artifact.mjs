// SPDX-License-Identifier: GPL-3.0-only
import {createHash} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {rm} from 'node:fs/promises';
import {Readable,Transform,Writable} from 'node:stream';
import {pipeline} from 'node:stream/promises';

export function artifactSource(source){
  return Buffer.isBuffer(source)?Readable.from([source]):createReadStream(source);
}

export async function transferArtifact(source,destination,{limit,signal,total,onProgress}={}){
  const hash=createHash('sha256'),prefix=Buffer.alloc(2);
  let bytes=0;
  const measure=new Transform({
    transform(chunk,_encoding,callback){
      if(bytes+chunk.length>limit){callback(Error('Update response is too large.'));return;}
      if(bytes<2)chunk.copy(prefix,bytes,0,2-bytes);
      bytes+=chunk.length;
      hash.update(chunk);
      try{onProgress?.(bytes,total);}catch(error){callback(error);return;}
      callback(null,chunk);
    }
  });
  let created=false;
  const output=destination?createWriteStream(destination,{flags:'wx',mode:0o600}):
    new Writable({write(_chunk,_encoding,callback){callback();}});
  if(destination)output.once('open',()=>{created=true;});
  try{
    await pipeline(source,measure,output,{signal});
    if(!bytes)throw Error('The update file was empty.');
    return {bytes,sha256:hash.digest('hex'),magic:prefix.toString('ascii')};
  }catch(error){
    if(created)await rm(destination,{force:true});
    throw error;
  }
}
