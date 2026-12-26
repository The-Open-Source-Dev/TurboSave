// SPDX-License-Identifier: GPL-3.0-only
import {createHash,createPublicKey,verify} from 'node:crypto';

export function verifyRelease(bytes,envelope,trust,{repository,version,now=Date.now()}){
  if(!Buffer.isBuffer(bytes)||bytes.length>100_000||envelope?.algorithm!=='Ed25519'||
     typeof envelope.keyId!=='string'||typeof envelope.signature!=='string'||
     !/^[A-Za-z0-9+/]{86}==$/.test(envelope.signature))throw Error('Invalid release signature.');
  const pinned=trust?.version===1&&trust.keys?.find(key=>key.id===envelope.keyId);
  if(!pinned)throw Error('The release signing key is not trusted.');
  const key=createPublicKey({key:Buffer.from(pinned.publicKey,'base64'),format:'der',type:'spki'});
  if(key.asymmetricKeyType!=='ed25519'||!verify(null,bytes,key,Buffer.from(envelope.signature,'base64')))throw Error('Release signature verification failed.');
  const manifest=JSON.parse(bytes.toString('utf8'));
  const issued=Date.parse(manifest?.issuedAt),expires=Date.parse(manifest?.expiresAt);
  if(manifest?.schema!==1||manifest.repository!==repository||manifest.version!==version||
     !Number.isFinite(issued)||!Number.isFinite(expires)||issued>now+300_000||expires<=now||
     expires<=issued||expires-issued>35*86400_000)throw Error('Release metadata is expired or does not match this release.');
  if(!Array.isArray(manifest.assets)||manifest.assets.length<1||manifest.assets.length>2)throw Error('Invalid Windows release assets.');
  const names=new Set();
  const allowed=['setup','portable'].map(type=>`TurboSave-Desktop-${version}-${type}.exe`);
  for(const asset of manifest.assets){
    if(!allowed.includes(asset?.name)||names.has(asset.name)||!Number.isSafeInteger(asset.bytes)||
       asset.bytes<1||asset.bytes>300_000_000||typeof asset.sha256!=='string'||
       !/^[a-f0-9]{64}$/.test(asset.sha256))throw Error('Invalid release asset identity.');
    names.add(asset.name);
  }
  return manifest;
}

export function verifyInstaller(bytes,asset){
  verifyInstallerIdentity({bytes:bytes.length,magic:bytes.toString('ascii',0,2),sha256:createHash('sha256').update(bytes).digest('hex')},asset);
}

export function verifyInstallerIdentity(file,asset){
  if(file.bytes!==asset.bytes||file.magic!=='MZ'||file.sha256!==asset.sha256)throw Error('Installer verification failed.');
}
