// SPDX-License-Identifier: GPL-3.0-only
import {randomUUID} from 'node:crypto';
import {accountProvider,readSignInCookies} from './youtube-session.mjs';

const pages={
  youtube:{
    start:'https://www.youtube.com/signin?next=%2F',
    navigation:['youtube.com','www.youtube.com','accounts.google.com','www.google.com'],
    resources:['youtube.com','ytimg.com','googlevideo.com','gstatic.com','googleapis.com','googleusercontent.com'],
  },
  instagram:{
    start:'https://www.instagram.com/accounts/login/',
    navigation:['instagram.com','www.instagram.com'],
    resources:['instagram.com','cdninstagram.com','fbcdn.net'],
  },
};

export function signInRequestAllowed(provider,value,{navigation=false}={}){
  accountProvider(provider);
  try{
    const url=new URL(value),page=pages[provider];
    if(url.protocol!=='https:'||url.username||url.password||url.port)return false;
    return page.navigation.includes(url.hostname)||(!navigation&&page.resources.some(domain=>url.hostname===domain||url.hostname.endsWith('.'+domain)));
  }catch{return false;}
}

export async function openAccountSignIn({BrowserWindow,Menu,dialog,session},{parent,provider,signal}){
  const {name}=accountProvider(provider);
  if(signal.aborted)return null;
  const partition=session.fromPartition('turbosave-sign-in-'+randomUUID(),{cache:false});
  let login,firstLoadTimer;
  const cancel=()=>{if(login&&!login.isDestroyed())login.destroy();};
  const blockDownload=event=>event.preventDefault();
  try{
    partition.setPermissionRequestHandler((_web,_permission,callback)=>callback(false));
    partition.setPermissionCheckHandler(()=>false);
    partition.webRequest.onBeforeRequest((details,callback)=>{
      const navigation=['mainFrame','subFrame'].includes(details.resourceType);
      callback({cancel:!signInRequestAllowed(provider,details.url,{navigation})});
    });
    partition.on('will-download',blockDownload);
    login=new BrowserWindow({parent,modal:true,title:name+' sign-in · TurboSave',width:900,height:680,
      autoHideMenuBar:false,backgroundColor:'#ffffff',webPreferences:{session:partition,sandbox:true,
        contextIsolation:true,nodeIntegration:false,webSecurity:true,webviewTag:false,devTools:false}});
    login.on('page-title-updated',event=>event.preventDefault());
    login.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    login.webContents.on('will-attach-webview',event=>event.preventDefault());
    const protectNavigation=event=>{if(!signInRequestAllowed(provider,event.url,{navigation:true}))event.preventDefault();};
    login.webContents.on('will-frame-navigate',protectNavigation);
    login.webContents.on('will-redirect',protectNavigation);
    signal.addEventListener('abort',cancel,{once:true});
    return await new Promise((resolve,reject)=>{
      let saving=false;
      const failLoad=()=>{
        if(login.isDestroyed())return;
        const retry=provider==='youtube'?' Try again or choose Use Firefox in Settings.':' Try again later.';
        reject(Error('The '+name+' sign-in page could not be loaded.'+retry));
      };
      // A site can start another navigation before Electron completes loadURL.
      // Give the replacement page time to load and report actual network failures.
      firstLoadTimer=setTimeout(failLoad,30_000);
      login.webContents.on('did-finish-load',()=>{
        if(signInRequestAllowed(provider,login.webContents.getURL(),{navigation:true}))clearTimeout(firstLoadTimer);
      });
      login.webContents.on('did-fail-load',(_event,code,_description,_url,isMainFrame)=>{
        if(isMainFrame&&code!==-3)failLoad();
      });
      login.once('closed',()=>resolve(null));
      const save=async()=>{
        if(saving||login.isDestroyed())return;
        saving=true;
        try{
          const rows=await readSignInCookies(partition.cookies,provider);
          if(!login.isDestroyed())resolve(rows);
        }catch{
          if(!login.isDestroyed())await dialog.showMessageBox(login,{type:'info',title:name+' session unavailable',
            message:'Finish signing in to '+name+' before choosing Save session.',
            detail:provider==='youtube'?'If Google rejects the built-in browser, close this window and use the Firefox option in Settings.':'If Instagram limits access, close this window and retry later.',
            buttons:['OK']}).catch(()=>{});
        }finally{saving=false;}
      };
      login.setMenu(Menu.buildFromTemplate([
        {label:'Save session',click:save},
        {label:'Cancel sign-in',click:cancel},
      ]));
      login.setMenuBarVisibility(true);
      if(signal.aborted){cancel();return;}
      login.loadURL(pages[provider].start).catch(error=>{
        if(error.code!=='ERR_ABORTED')failLoad();
      });
    });
  }finally{
    clearTimeout(firstLoadTimer);
    signal.removeEventListener('abort',cancel);
    cancel();
    partition.webRequest.onBeforeRequest((_details,callback)=>callback({cancel:true}));
    partition.removeListener('will-download',blockDownload);
    const closed=await Promise.allSettled([partition.closeAllConnections()]);
    const cleared=await Promise.allSettled([partition.clearStorageData(),partition.clearCache(),partition.clearAuthCache()]);
    if([...closed,...cleared].some(result=>result.status==='rejected'))throw Error('Could not clear the temporary sign-in window. Restart TurboSave and try again.');
  }
}
