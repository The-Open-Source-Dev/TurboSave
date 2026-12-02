// SPDX-License-Identifier: GPL-3.0-only
export function clipRange(value,duration){
  const {startMs,endMs,mode}=value||{};
  if(!Number.isSafeInteger(startMs)||!Number.isSafeInteger(endMs)||!Number.isFinite(duration)||
     startMs<0||endMs>Math.floor(duration*1000)||endMs-startMs<100||
     endMs-startMs>7_200_000||!['fast','accurate'].includes(mode)){
    throw Error('Choose a valid clip between 0.1 seconds and 2 hours, within the video duration.');
  }
  return {startMs,endMs,mode};
}

export function sectionArgs(clip){
  return ['--no-continue','--download-sections',`*${clip.startMs/1000}-${clip.endMs/1000}`,
    clip.mode==='accurate'?'--force-keyframes-at-cuts':'--no-force-keyframes-at-cuts',
    '--downloader-args','ffmpeg_i:-protocol_whitelist http,https,tcp,tls,httpproxy -tls_verify 1',
    '--downloader-args','ffmpeg_o:-threads 2'];
}

export function clipSelector(format){
  if(!format?.clipCapable||!['video','audio'].includes(format.kind))throw Error('Select a format that supports section downloads.');
  return format.selector.split('+').map(id=>`${id}[protocol=https]`).join('+');
}

export function clipKeys(keys,clip){
  return clip?keys.map(key=>`${key}:clip:${clip.startMs}-${clip.endMs}`):keys;
}

export function verifyClipDuration(duration,clip){
  const expected=(clip.endMs-clip.startMs)/1000, tolerance=clip.mode==='accurate'?0.25:2;
  if(!Number.isFinite(duration)||duration<=0||Math.abs(duration-expected)>tolerance||
     (clip.mode==='fast'&&duration>expected*2)){
    throw Error('The source did not produce the selected clip length. Try Accurate Trim or another format.');
  }
}
