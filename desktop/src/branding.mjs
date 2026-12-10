// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
export const APP_ID='org.turbosave.desktop';
export const APP_NAME='TurboSave Desktop';
export const appIdFor=isPackaged=>isPackaged?APP_ID:APP_ID+'.dev';
export function isLegacyDevShortcut(shortcut){
  return shortcut?.appUserModelId===APP_ID&&typeof shortcut.target==='string'&&
    /[\\/]node_modules[\\/]electron[\\/]dist[\\/]electron\.exe$/i.test(shortcut.target);
}
export function isBrandedStartShortcut(shortcut,executable){
  const samePath=value=>typeof value==='string'&&path.normalize(value).toLowerCase()===path.normalize(executable).toLowerCase();
  return shortcut?.appUserModelId===APP_ID&&samePath(shortcut.target)&&samePath(shortcut.icon)&&shortcut.iconIndex===0;
}
export function taskbarDetails({executable,iconPath=executable,isPackaged=true,useStartMenuShortcut=false}){
  for(const value of [executable,iconPath])if(typeof value!=='string'||!path.isAbsolute(value)||/["\r\n]/.test(value))throw Error('Invalid Windows branding path.');
  const appId=appIdFor(isPackaged);
  if(isPackaged&&useStartMenuShortcut)return {appId};
  return {appId,appIconPath:iconPath,appIconIndex:0,relaunchCommand:`"${executable}"`,relaunchDisplayName:APP_NAME};
}
