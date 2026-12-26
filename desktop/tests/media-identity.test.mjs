import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Readable} from 'node:stream';
import {verifyMediaIdentity} from '../src/media-identity.mjs';

const source='https://media.example/fixture';
const box=(type,data=Buffer.alloc(0))=>{
  const header=Buffer.alloc(8);
  header.writeUInt32BE(8+data.length);
  header.write(type,4);
  return Buffer.concat([header,data]);
};
const ftyp=box('ftyp',Buffer.from('isom\0\0\0\0isom'));
const moov=box('moov',Buffer.concat([box('mvhd'),box('trak',Buffer.from('vide'))]));
const validate=async value=>({url:new URL(value),addresses:[{address:'1.1.1.1',family:4}]});

function responseFixture(responses){
  const requested=[];
  return {requested,request(url,options,callback){
    requested.push({url:url.href,options});
    const response=responses.shift();
    assert.ok(response,'unexpected media request');
    const req=new EventEmitter();
    req.end=()=>{
      const res=Readable.from([response.bytes??Buffer.alloc(0)]);
      res.statusCode=response.status??200;
      res.headers=response.headers??{};
      callback(res);
    };
    return req;
  }};
}

test('identity rejects HTML, GIF and an MP4 signature with missing movie metadata',async()=>{
  for(const bytes of [Buffer.from('<html>'),Buffer.from('GIF89a'),ftyp]){
    const {request}=responseFixture([{bytes}]);
    assert.equal(await verifyMediaIdentity(source,'mp4',{request,validate}),false);
  }
});

test('identity accepts a video MP4 whose movie box is in a bounded tail range',async()=>{
  const n=65536,total=n*3,start=total-n;
  const {request,requested}=responseFixture([
    {bytes:ftyp,status:206,headers:{'content-range':`bytes 0-${n-1}/${total}`}},
    {bytes:moov,status:206,headers:{'content-range':`bytes ${start}-${total-1}/${total}`}}
  ]);
  assert.equal(await verifyMediaIdentity(source,'mp4',{request,validate}),true);
  assert.deepEqual(requested.map(item=>item.options.headers.Range),[`bytes=0-${n-1}`,`bytes=${start}-${total-1}`]);
});

test('identity routes every redirect through the public-address validator',async()=>{
  const {request,requested}=responseFixture([{status:302,headers:{location:'https://blocked.example/asset'}}]);
  const checked=[];
  const publicOnly=async value=>{
    checked.push(value);
    if(value!==source)throw Error('destination rejected');
    return validate(value);
  };
  assert.equal(await verifyMediaIdentity(source,'mp4',{request,validate:publicOnly}),false);
  assert.deepEqual(checked,[source,'https://blocked.example/asset']);
  assert.equal(requested.length,1);
});
