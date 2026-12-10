// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {openAccountSignIn,signInRequestAllowed} from '../src/account-sign-in.mjs';

test('sign-in navigation and subresources are limited to the selected HTTPS provider',()=>{
  assert.equal(signInRequestAllowed('youtube','https://accounts.google.com/ServiceLogin',{navigation:true}),true);
  assert.equal(signInRequestAllowed('youtube','https://i.ytimg.com/asset.png'),true);
  assert.equal(signInRequestAllowed('instagram','https://static.cdninstagram.com/asset.js'),true);
  for(const url of ['https://www.youtube.com.attacker.test/','https://accounts.google.com/','https://localhost/','file:///C:/Windows/','http://www.instagram.com/','https://www.instagram.com:444/']){
    assert.equal(signInRequestAllowed('instagram',url),false,url);
  }
  assert.equal(signInRequestAllowed('instagram','https://static.cdninstagram.com/',{navigation:true}),false);
});

function fixture(loadFailure,provider='instagram'){
  const events=[];
  const partition=new EventEmitter();
  partition.setPermissionRequestHandler=handler=>partition.ask=handler;
  partition.setPermissionCheckHandler=handler=>partition.check=handler;
  partition.webRequest={onBeforeRequest:handler=>partition.request=handler};
  partition.cookies={get:async filter=>{
    events.push(['read',filter]);
    return [{domain:'.instagram.com',path:'/',name:'sessionid',value:'SYNTHETIC_AUTH_VALUE',secure:true,httpOnly:true,session:true}];
  }};
  for(const action of ['closeAllConnections','clearStorageData','clearCache','clearAuthCache']){
    partition[action]=async()=>{events.push(action);};
  }
  class TestWindow extends EventEmitter{
    constructor(options){
      super();
      this.options=options;
      this.webContents=new EventEmitter();
      this.webContents.getURL=()=>this.url;
      this.webContents.setWindowOpenHandler=handler=>this.popups=handler;
      this.destroyed=false;
      fixtureWindow=this;
    }
    setMenu(menu){this.menu=menu;}
    setMenuBarVisibility(visible){this.menuVisible=visible;}
    isDestroyed(){return this.destroyed;}
    destroy(){this.destroyed=true;this.emit('closed');}
    async loadURL(url){this.url=url;if(loadFailure)throw loadFailure;}
  }
  let fixtureWindow;
  const native={BrowserWindow:TestWindow,Menu:{buildFromTemplate:items=>items},
    dialog:{showMessageBox:async()=>{}},session:{fromPartition:(name,options)=>{
      events.push(['partition',name,options]);
      return partition;
    }}};
  const controller=new AbortController();
  const signIn=()=>openAccountSignIn(native,{parent:{},provider,signal:controller.signal});
  return {events,partition,controller,signIn,window:()=>fixtureWindow};
}

test('only the native Save action reads cookies and it clears the isolated browser before returning',async()=>{
  const f=fixture();
  const result=f.signIn();
  const login=f.window();
  assert.match(f.events[0][1],/^turbosave-sign-in-/);
  assert.deepEqual(f.events[0][2],{cache:false});
  const prefs=login.options.webPreferences;
  assert.equal(prefs.preload,undefined);
  assert.equal(prefs.nodeIntegration,false);
  assert.equal(prefs.contextIsolation,true);
  assert.equal(prefs.sandbox,true);
  assert.equal(prefs.webSecurity,true);
  assert.equal(login.menuVisible,true);
  assert.deepEqual(login.popups(),{action:'deny'});
  assert.equal(f.partition.check(),false);
  f.partition.ask(null,null,value=>assert.equal(value,false));
  let blocked=false;
  login.webContents.emit('will-redirect',{url:'https://www.youtube.com/',preventDefault(){blocked=true;}});
  assert.ok(blocked);
  assert.equal(login.url,'https://www.instagram.com/accounts/login/');
  assert.equal(f.events.length,1);
  await login.menu[0].click();
  assert.equal((await result)[0].domain,'.instagram.com');
  assert.equal(login.destroyed,true);
  assert.deepEqual(f.events.slice(1),[['read',{domain:'instagram.com'}],'closeAllConnections','clearStorageData','clearCache','clearAuthCache']);
});

test('cancelling sign-in clears the partition without reading cookies',async()=>{
  const f=fixture();
  const result=f.signIn();
  f.controller.abort();
  assert.equal(await result,null);
  assert.deepEqual(f.events.slice(1),['closeAllConnections','clearStorageData','clearCache','clearAuthCache']);
});


test('a superseded first navigation leaves the sign-in window open',async()=>{
  const f=fixture(Object.assign(Error('Navigation was superseded'),{code:'ERR_ABORTED',errno:-3}));
  const result=f.signIn();
  // Keep an early rejection observed while checking the window state.
  void result.catch(()=>{});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.window().destroyed,false);
  f.window().webContents.emit('did-finish-load');
  await f.window().menu[0].click();
  assert.equal((await result)[0].domain,'.instagram.com');
});

test('a genuine main-frame load failure closes the window without reading cookies',async()=>{
  const f=fixture();
  const result=f.signIn();
  f.window().webContents.emit('did-fail-load',{},-101,'ERR_CONNECTION_RESET',f.window().url,true);
  await assert.rejects(result,/sign-in page could not be loaded/);
  assert.equal(f.window().destroyed,true);
  assert.ok(!f.events.some(event=>Array.isArray(event)&&event[0]==='read'));
});

test('YouTube opens the official sign-in route instead of the homepage',async()=>{
  const f=fixture(undefined,'youtube');
  const result=f.signIn();
  try{
    assert.equal(f.window().url,'https://www.youtube.com/signin?next=%2F');
    assert.equal(f.events.length,1);
  }finally{
    f.controller.abort();
    await result;
  }
});
