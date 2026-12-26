import https from 'node:https';
import {publicTarget} from './media.mjs';

const sampleSize=64*1024;
const redirects=new Set([301,302,303,307,308]);

async function boundedTarget(value,validate,signal){
  signal.throwIfAborted();
  let abort;
  const deadline=new Promise((_,reject)=>{
    abort=()=>reject(signal.reason);
    signal.addEventListener('abort',abort,{once:true});
  });
  try{return await Promise.race([validate(value),deadline]);}
  finally{signal.removeEventListener('abort',abort);}
}

async function sample(value,range,{signal,request,validate}){
  for(let hops=0;hops<=2;hops++){
    const {url,addresses}=await boundedTarget(value,validate,signal);
    const response=await new Promise((resolve,reject)=>{
      const req=request(url,{agent:false,signal,headers:{Range:range,'Accept-Encoding':'identity','User-Agent':'TurboSave-Desktop'},
        lookup(_host,options,done){options?.all?done(null,addresses):done(null,addresses[0].address,addresses[0].family);}},res=>{
        res.on('error',reject);
        if(redirects.has(res.statusCode)&&res.headers.location){
          res.destroy();resolve({redirect:res.headers.location});return;
        }
        if(![200,206].includes(res.statusCode)||
           (res.headers['content-encoding']&&res.headers['content-encoding']!=='identity')){
          res.destroy();reject(Error('Media sample is unavailable.'));return;
        }
        const chunks=[];
        let size=0;
        const finish=()=>resolve({bytes:Buffer.concat(chunks,size),url:url.href,range:res.headers['content-range']});
        res.on('data',chunk=>{
          const available=chunk.subarray(0,sampleSize-size);
          chunks.push(available);size+=available.length;
          if(size===sampleSize){finish();res.destroy();}
        });
        res.on('aborted',()=>reject(Error('Media sample was interrupted.')));
        res.on('end',finish);
      });
      req.on('error',reject);req.end();
    });
    if(!response.redirect)return response;
    value=new URL(response.redirect,url).href;
  }
  throw Error('Too many media redirects.');
}

function movieMetadata(bytes){
  // An ISO BMFF signature alone is compatible with truncated files and non-video images.
  for(let at=bytes.indexOf('moov',4);at>=4;at=bytes.indexOf('moov',at+4)){
    const size=bytes.readUInt32BE(at-4);
    if(size<24||at-4+size>bytes.length)continue;
    const payload=bytes.subarray(at+4,at-4+size);
    if(payload.includes('mvhd')&&payload.includes('trak')&&payload.includes('vide'))return true;
  }
  return false;
}

export async function verifyMediaIdentity(value,extension,{signal=AbortSignal.timeout(5000),request=https.request,validate=publicTarget}={}){
  try{
    const options={signal,request,validate};
    const head=await sample(value,`bytes=0-${sampleSize-1}`,options);
    if(head.range&&!/^bytes 0-/i.test(head.range))return false;
    if(extension==='webm'||extension==='mkv'){
      return head.bytes.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]))&&
        head.bytes.subarray(0,128).includes(extension==='webm'?'webm':'matroska')&&
        head.bytes.includes(Buffer.from([0x16,0x54,0xae,0x6b]));
    }
    if(!['mp4','mov'].includes(extension))return false;
    if(movieMetadata(head.bytes))return true;
    const total=Number(head.range?.match(/\/(\d+)$/)?.[1]);
    if(head.bytes.toString('ascii',4,8)!=='ftyp'||!Number.isSafeInteger(total)||total<=sampleSize)return false;
    const tail=await sample(head.url,`bytes=${total-sampleSize}-${total-1}`,options);
    return tail.range===`bytes ${total-sampleSize}-${total-1}/${total}`&&movieMetadata(tail.bytes);
  }catch{return false;}
}
