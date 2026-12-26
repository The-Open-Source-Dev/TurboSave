// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';

export const fallbackFFmpegVersion='9.1';

export function nodeReleaseChecksum(text){
  const match=text.match(/^([a-f0-9]{64})\s+(node-(v24\.\d+\.\d+)-win-x64\.zip)\s*$/m);
  if(!match)throw Error('Node.js publisher checksum missing.');
  const [,sha256,name,version]=match;
  return {version,url:`https://nodejs.org/dist/${version}/${name}`,sha256,source:'https://github.com/nodejs/node'};
}

export function outsideDirectory(root,directory,paths=path){
  const relative=paths.relative(root,directory);
  return paths.isAbsolute(relative)||relative==='..'||relative.startsWith('..'+paths.sep);
}
