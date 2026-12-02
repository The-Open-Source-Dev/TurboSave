import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {windowsSystemTool} from '../src/system-tools.mjs';
if(!process.env.CSC_LINK&&!process.env.WIN_CSC_LINK)throw Error('A code-signing certificate is required. Configure CSC_LINK and enter its password privately before a signed release build.');
if(!/^[a-f0-9]{40}$/i.test(process.env.TURBOSAVE_SIGNER_THUMBPRINT||''))throw Error('Set TURBOSAVE_SIGNER_THUMBPRINT to the expected signing certificate thumbprint.');
const cli=fileURLToPath(new URL('../node_modules/electron-builder/cli.js',import.meta.url));
const cwd=fileURLToPath(new URL('..',import.meta.url));
const child=spawn(process.execPath,[cli,'--win','portable','nsis','--x64','--publish','never','-c.win.signAndEditExecutable=true','-c.win.signExecutable=true','-c.forceCodeSigning=true'],{cwd,stdio:'inherit',env:{...process.env,ELECTRON_BUILDER_COMPRESSION_LEVEL:'3'}});
child.on('error',error=>{console.error(error.message);process.exitCode=1;});
child.on('exit',code=>{
  if(code!==0){process.exitCode=code??1;return;}
  const {CSC_LINK,WIN_CSC_LINK,CSC_KEY_PASSWORD,WIN_CSC_KEY_PASSWORD,...verificationEnv}=process.env;
  const script=fileURLToPath(new URL('./verify-windows-signing.ps1',import.meta.url));
  const verify=spawn(windowsSystemTool('powershell'),['-NoProfile','-NonInteractive','-File',script],{cwd,stdio:'inherit',env:verificationEnv});
  verify.on('error',error=>{console.error(error.message);process.exitCode=1;});
  verify.on('exit',result=>{process.exitCode=result??1;});
});
