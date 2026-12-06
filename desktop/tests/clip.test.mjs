import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {existsSync} from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {LocalEngine} from '../src/engine.mjs';
import {clipRange,clipSelector,sectionArgs,verifyClipDuration} from '../src/clip.mjs';

const clip=(startMs,endMs,mode='fast')=>({startMs,endMs,mode});
const format={id:'1',selector:'fixture',clipCapable:true,kind:'video',sound:'with',extension:'mp4',quality:'Fixture'};

test('clip ranges reject invalid native inputs and create only fixed section arguments',()=>{
  for(const value of [null,clip(-1,1000),clip(1,0),clip(0,30_001),clip('0',1000),clip(0,99),clip(0,1000,'unknown')]){
    assert.throws(()=>clipRange(value,30),/valid clip/);
  }
  assert.deepEqual(clipRange(clip(0,30_000),30),clip(0,30_000));
  assert.ok(sectionArgs(clip(1234,9876,'accurate')).includes('*1.234-9.876'));
  assert.ok(sectionArgs(clip(1234,9876,'accurate')).includes('--force-keyframes-at-cuts'));
  assert.throws(()=>clipSelector({...format,clipCapable:false}),/section downloads/);
  assert.throws(()=>verifyClipDuration(30,clip(1000,2000)),/clip length/);
});

test('clips are placed in the regular queue with range-specific duplicate and restart state',async t=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'turbosave-clip-queue-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const engine=new LocalEngine({toolsDir:path.resolve('vendor'),stateDir:dir,downloadsDir:dir});
  engine.pump=()=>{};
  engine.media.set('m',{source:'https://example.com/video',title:'Video',duration:30,formats:[format],keys:['fixture:video'],created:Date.now()});
  const enqueue=clip=>engine.enqueue({mediaId:'m',formatId:'1',...(clip?{clip}:{})});
  await enqueue();
  await enqueue(clip(0,2000));
  await enqueue(clip(3000,5000,'accurate'));
  await assert.rejects(enqueue(clip(0,2000,'accurate')),/already in/);
  assert.equal(engine.pending().length,3);
  const saved=JSON.parse(await readFile(path.join(dir,'state.json'),'utf8'));
  assert.equal(saved.version,2);
  assert.deepEqual(saved.jobs.find(job=>job.clip?.mode==='accurate').clip,clip(3000,5000,'accurate'));
});

// Four yt-dlp launches each unpack the Windows executable before touching the fixture.
const clipProcessTimeout=60_000;
test('verified engines cut original video and audio from a range-served synthetic fixture', {
  timeout:300_000,skip:!existsSync(path.resolve('vendor/bin/yt-dlp.exe'))&&'Prepare pinned tools for actual clip extraction',
},async t=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'turbosave-clip-media-'));
  const engine=new LocalEngine({toolsDir:path.resolve('vendor'),stateDir:dir,downloadsDir:dir});
  t.after(async()=>{await engine.close();await rm(dir,{recursive:true,force:true});});
  const input=path.join(dir,'fixture.mp4');
  await engine.run(engine.tool('ffmpeg'),['-v','error','-f','lavfi','-i','testsrc2=size=480x270:rate=25:duration=35',
    '-f','lavfi','-i','sine=frequency=440:duration=35','-c:v','libx264','-preset','ultrafast','-g','50','-threads','2',
    '-c:a','aac','-movflags','faststart','-shortest',input],{timeout:30_000});
  const source=await readFile(input);
  const videoTrack=path.join(dir,'video.mp4'),audioTrack=path.join(dir,'audio.m4a');
  await engine.run(engine.tool('ffmpeg'),['-v','error','-i',input,'-map','0:v','-c','copy','-movflags','faststart',videoTrack,
    '-map','0:a','-c','copy','-movflags','faststart',audioTrack]);
  const assets=new Map([['/fixture.mp4',source],['/video.mp4',await readFile(videoTrack)],['/audio.m4a',await readFile(audioTrack)]]);
  const ranges=[];
  let bytesSent=0;
  const server=http.createServer((req,res)=>{
    const source=assets.get(req.url);
    if(!source){res.writeHead(404);res.end();return;}
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
    const start=range?Number(range[1]):0,end=range?.[2]?Math.min(Number(range[2]),source.length-1):source.length-1;
    ranges.push(start);
    res.writeHead(range?206:200,{'Content-Type':req.url.endsWith('.m4a')?'audio/mp4':'video/mp4','Accept-Ranges':'bytes','Content-Length':end-start+1,
      ...(range?{'Content-Range':`bytes ${start}-${end}/${source.length}`}:{})});
    if(req.method==='HEAD'){res.end();return;}
    const timer=setInterval(()=>{
      const next=offset+8192;
      const chunk=source.subarray(offset,Math.min(next,end+1));
      res.write(chunk);bytesSent+=chunk.length;offset=next;
      if(offset>end){clearInterval(timer);res.end();}
    },1);
    let offset=start;res.on('close',()=>clearInterval(timer));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close();});
  const url=`http://127.0.0.1:${server.address().port}/fixture.mp4`;
  const info=path.join(dir,'fixture.json');
  await writeFile(info,JSON.stringify({id:'turbosave-clip-fixture',title:'Original test media',duration:35,formats:[
    {format_id:'fixture',url,protocol:'http',ext:'mp4',vcodec:'avc1',acodec:'aac',height:270}]}));
  for(const selected of [clip(0,2000),clip(11_000,15_000,'accurate'),clip(32_000,35_000,'accurate')]){
    const sentBefore=bytesSent;
    const target=path.join(dir,`clip-${selected.startMs}.mp4`);
    await engine.verifier.verify(engine.tool('yt-dlp'));
    await promisify(execFile)(engine.tool('yt-dlp'),['--ignore-config','--no-plugin-dirs','--no-cache-dir','--proxy','',
      '--ffmpeg-location',path.dirname(engine.tool('ffmpeg')),
      '--load-info-json',info,...sectionArgs(selected).map(arg=>arg.replace(' -tls_verify 1','')),
      '--format',clipSelector(format).replace('[protocol=https]','[protocol=http]'),'--output',target],{timeout:clipProcessTimeout});
    assert.ok(bytesSent-sentBefore<source.length,'A clip should transfer less than the whole fixture');
    const probe=JSON.parse(await engine.run(engine.tool('ffprobe'),['-v','error','-show_entries','stream=codec_type,start_time,duration:format=duration','-of','json',target]));
    verifyClipDuration(Number(probe.format.duration),selected);
    assert.deepEqual(probe.streams.map(stream=>stream.codec_type),['video','audio']);
    assert.ok(Math.abs(Number(probe.streams[0].start_time)-Number(probe.streams[1].start_time))<0.25);
  }
  const adaptive={...format,selector:'video+audio'};
  const trackInfo=path.join(dir,'adaptive.json');
  await writeFile(trackInfo,JSON.stringify({id:'adaptive',title:'Original adaptive fixture',duration:35,formats:[
    {format_id:'video',url:new URL('/video.mp4',url).href,protocol:'http',ext:'mp4',vcodec:'avc1',acodec:'none',height:270},
    {format_id:'audio',url:new URL('/audio.m4a',url).href,protocol:'http',ext:'m4a',vcodec:'none',acodec:'aac'}
  ]}));
  const adaptiveClip=clip(9000,12_000,'accurate'),mergedOutput=path.join(dir,'adaptive.mp4');
  const sentBefore=bytesSent;
  await promisify(execFile)(engine.tool('yt-dlp'),['--ignore-config','--no-plugin-dirs','--no-cache-dir','--proxy','',
    '--ffmpeg-location',path.dirname(engine.tool('ffmpeg')),'--load-info-json',trackInfo,
    ...sectionArgs(adaptiveClip).map(arg=>arg.replace(' -tls_verify 1','')),
    '--format',clipSelector(adaptive).replaceAll('[protocol=https]','[protocol=http]'),
    '--merge-output-format','mp4','--output',mergedOutput],{timeout:clipProcessTimeout});
  const merged=JSON.parse(await engine.run(engine.tool('ffprobe'),['-v','error','-show_entries','stream=codec_type,start_time:format=duration','-of','json',mergedOutput]));
  verifyClipDuration(Number(merged.format.duration),adaptiveClip);
  assert.deepEqual(merged.streams.map(stream=>stream.codec_type),['video','audio']);
  assert.ok(Math.abs(Number(merged.streams[0].start_time)-Number(merged.streams[1].start_time))<0.25);
  assert.ok(bytesSent-sentBefore<assets.get('/video.mp4').length+assets.get('/audio.m4a').length);
  assert.ok(ranges.some(offset=>offset>0),'The engine should seek with HTTP byte ranges');
});
