// SPDX-License-Identifier: GPL-3.0-only
import {appendFile,readFile} from 'node:fs/promises';
import {UpdateService} from '../src/updates.mjs';

const pins=JSON.parse(await readFile(new URL('../engines.lock.json',import.meta.url),'utf8'));
const versions={'yt-dlp':pins.yt.version,ffmpeg:'ffmpeg version '+pins.ff.version,node:pins.node.version};
const updates=new UpdateService({engine:{versions}});
const engines=[['yt-dlp',pins.yt.version],['ffmpeg',pins.ff.version],['node',pins.node.version]];
const results=await Promise.allSettled(engines.map(([kind])=>updates.check(kind)));
const summary=['## TurboSave engine freshness','','| Engine | Pinned | Publisher | Status |','| --- | --- | --- | --- |'];
for(const [index,[name,pinned]] of engines.entries()){
  const result=results[index];
  if(result.status==='rejected'){
    console.error(name+': publisher metadata could not be verified ('+result.reason.message+')');
    summary.push('| '+[name,pinned,'Unavailable','Check failed'].join(' | ')+' |');
    process.exitCode=1;
    continue;
  }
  const {latest,available}=result.value,status=available?'Update available':latest.replace(/^v/,'')===pinned.replace(/^v/,'')?'Current':'Pin is newer than publisher feed';
  console.log(name+': '+pinned+' → '+latest+' ('+status+')');
  if(available&&process.env.GITHUB_ACTIONS==='true')console.log('::warning title=Engine update available::'+name+' '+pinned+' → '+latest);
  summary.push('| '+[name,pinned,latest,status].join(' | ')+' |');
}
if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,summary.join('\n')+'\n');
