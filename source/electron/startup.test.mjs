import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import test from 'node:test';

test('main module finishes evaluation before Electron ready, preventing a circular startup wait',()=>{
  const entry=new URL('./main.mjs',import.meta.url).href;
  const code=`
    import vm from 'node:vm';import fs from 'node:fs/promises';import os from 'node:os';
    const file=${JSON.stringify(entry)};
    const app={setName(){},setAppUserModelId(){},setPath(){},getPath:()=>os.tmpdir(),commandLine:{getSwitchValue:()=>''},requestSingleInstanceLock:()=>true,on(){},whenReady:()=>new Promise(()=>{}),quit(){}};
    const context=vm.createContext({console,process,URL,setTimeout,clearTimeout});
    const electron={app,BrowserWindow:class{},dialog:{},ipcMain:{handle(){}},shell:{},session:{}};
    const main=new vm.SourceTextModule(await fs.readFile(new URL(file),'utf8'),{context,identifier:file,initializeImportMeta:meta=>{meta.url=file;}});
    await main.link(async(specifier)=>{const values=specifier==='electron'?electron:await import(specifier.startsWith('.')?new URL(specifier,file).href:specifier);return new vm.SyntheticModule(Object.keys(values),function(){for(const [key,value]of Object.entries(values))this.setExport(key,value);},{context});});
    let timer;try{await Promise.race([main.evaluate(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Main module waits for ready before finishing evaluation')),1000);})]);}finally{clearTimeout(timer);}
  `;
  const result=spawnSync(process.execPath,['--experimental-vm-modules','--input-type=module','-e',code],{encoding:'utf8',timeout:5000,windowsHide:true});
  assert.equal(result.status,0,result.stderr||String(result.error??'startup harness failed'));
});
