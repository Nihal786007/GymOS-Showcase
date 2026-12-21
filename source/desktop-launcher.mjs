import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {defaultWorkspaceDatabasePath,workspaceTag} from './shared/profile.mjs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.dirname(fileURLToPath(import.meta.url));
const version=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version;
const expectedTag=createHash('sha256').update(workspaceTag(process.env.GYMOS_DB_PATH||defaultWorkspaceDatabasePath())).digest('hex');
const port=Number(process.env.API_PORT||4317);
const url=`http://127.0.0.1:${port}`;
async function running(){try{const response=await fetch(`${url}/api/status`,{signal:AbortSignal.timeout(800)});if(!response.ok)return false;const status=await response.json();if(status.version!==version||status.settingsSchema!==6||status.workspaceTag!==expectedTag){console.error('This preview port belongs to an older app or another gym workspace. Close that preview from Settings, then reopen this shortcut. No records were changed.');process.exitCode=1;}return true;}catch{return false;}}
async function waitForServer(){for(let i=0;i<40;i++){if(await running())return true;await new Promise(resolve=>setTimeout(resolve,400));}return false;}

if(!(await running())){
  const cli=path.join(root,'node_modules','tsx','dist','cli.mjs');
  const dataDirectory=path.dirname(process.env.GYMOS_DB_PATH||defaultWorkspaceDatabasePath());fs.mkdirSync(dataDirectory,{recursive:true});
  const previewLog=path.join(dataDirectory,'preview.log');
  if(fs.existsSync(previewLog)&&fs.statSync(previewLog).size>1024*1024)fs.renameSync(previewLog,previewLog+'.previous');
  const output=fs.openSync(previewLog,'a');
  try{
    fs.writeSync(output,new Date().toISOString()+' Starting GymOS '+version+' on local port '+port+'\n');
    const child=spawn(process.execPath,[cli,path.join(root,'server','index.ts')],{
      cwd:root,detached:true,windowsHide:true,stdio:['ignore',output,output],
      env:{...process.env,NODE_ENV:'production',GYMOS_APP_VERSION:version},
    });
    child.once('error',error=>{fs.appendFileSync(previewLog,'Preview startup failed: '+error.message+'\n');});child.unref();
  }finally{fs.closeSync(output);}
  if(!(await waitForServer())){
    console.error('GymOS Manager could not start. See preview.log beside this preview database; saved records were not reset.');
    process.exitCode=1;
  }
}

if(process.exitCode!==1&&process.env.GYMOS_TEST_NO_BROWSER!=='1'){
  if(process.platform==='win32'){
    const browser=spawn('cmd.exe',['/c','start','',url],{cwd:root,detached:true,windowsHide:true,stdio:'ignore'});
    browser.unref();
  }else{
    const browser=spawn('xdg-open',[url],{cwd:root,detached:true,stdio:'ignore'});
    browser.unref();
  }
}
