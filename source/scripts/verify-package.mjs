import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createReadStream } from 'node:fs';
import os from 'node:os';
const require=createRequire(import.meta.url);
const {extractFile,listPackage}=require('@electron/asar');
const {getCurrentFuseWire,FuseV1Options}=require('@electron/fuses');
const {getPath7za}=require('app-builder-lib/out/toolsets/7zip');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const pkg=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
const directory=process.argv[2]?path.resolve(process.argv[2]):path.join(root,'release',pkg.version);const unpacked=path.join(directory,'win-unpacked');const resources=path.join(unpacked,'resources');
const installer=path.join(directory,pkg.build.artifactName);const executable=path.join(unpacked,pkg.productName+'.exe');
const checks=[];
function pass(name){checks.push(name);console.log('PASS: '+name);}
try{
const archive=path.join(resources,'app.asar');
const metadata=JSON.parse(extractFile(archive,'package.json').toString());assert.equal(metadata.version,pkg.version);assert.equal(metadata.productName,'GymOS Manager');assert.equal(pkg.build.appId,'com.mmbuilds.manager');assert.equal(metadata.author.name,'Nihal Arfain Ahmed');for(const file of ['electron/main.mjs','electron/preload.cjs','electron/security.mjs','electron/pdf-file.mjs','shared/phone.mjs','shared/profile.mjs'])assert.deepEqual(extractFile(archive,file),await fs.readFile(path.join(root,file)),file);pass('Versioned archive matches the desktop entry, preload, security and PDF source files');
for(const file of ['ui/index.html','runtime/node.exe','runtime/server.cjs',`licenses/node-v24.18.0-LICENSE.txt`])await fs.access(path.join(resources,file));
const runtime=JSON.parse(await fs.readFile(path.join(resources,'runtime/runtime-manifest.json'),'utf8'));assert.equal(runtime.appVersion,pkg.version);assert.equal(runtime.arch,'x64');pass('Physical UI, complete runtime manifest and Node redistribution notices are present');
for(const file of [executable,path.join(resources,'runtime/node.exe')]){const bytes=await fs.readFile(file);assert.equal(bytes.readUInt16LE(bytes.readUInt32LE(0x3c)+4),0x8664);}pass('Application and embedded Node runtime are Windows x64 binaries');
const wire=await getCurrentFuseWire(executable);
for(const key of ['RunAsNode','EnableNodeOptionsEnvironmentVariable','EnableNodeCliInspectArguments','GrantFileProtocolExtraPrivileges'])assert.equal(wire[FuseV1Options[key]],48,key);
for(const key of ['EnableEmbeddedAsarIntegrityValidation','OnlyLoadAppFromAsar'])assert.equal(wire[FuseV1Options[key]],49,key);
pass('Production Electron security fuses match the required settings');
const privatePayload=/(?:^|[/\\])(?:\.env(?:\.[^/\\]+)?|sales-demo|seed-sales-demo\.ts|PREVIEW-SALES-DEMO\.bat)(?:$|[/\\])|\.(?:sqlite3?|db)(?:-(?:wal|shm|journal))?$/i;
for(const file of [...await payloadFiles(resources),...listPackage(archive)]){
  assert.ok(!privatePayload.test(file),'Private workspace material found in app payload: '+file);
}
assert.equal(pkg.build.nsis.deleteAppDataOnUninstall,false);
assert.equal(pkg.build.nsis.createDesktopShortcut,true);
assert.equal(pkg.build.nsis.createStartMenuShortcut,true);
pass('Payload excludes private databases and the sales demo. Installer configuration enables both shortcuts and keeps user data on uninstall');
const bytes=await fs.readFile(installer);assert.ok(bytes.includes(Buffer.from('Nullsoft')));
assert.ok(bytes.length>1_000_000,'Installer is an incomplete build stub');
const blockmap=JSON.parse(gunzipSync(await fs.readFile(installer+'.blockmap')).toString());
assert.equal(blockmap.version,'2');assert.equal(blockmap.files.length,1);
assert.equal(blockmap.files[0].offset,0);
assert.equal(blockmap.files[0].sizes.reduce((sum,size)=>sum+size,0),bytes.length,'Completed block map does not match installer length');
assert.equal(blockmap.files[0].sizes.length,blockmap.files[0].checksums.length);
pass('Versioned NSIS installer is complete and matches its generated block map length');
await verifyEmbeddedPayload();
pass('Installer archive extracts successfully and every payload file matches the unpacked build');
const report={version:pkg.version,status:'PASS',installerComplete:true,installer:path.relative(root,installer).split(path.sep).join('/'),bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex').toUpperCase(),passed:checks.length,checks,scope:'Static package verification only; not GUI startup, installation, update, uninstall or Windows reboot approval.'};
await fs.mkdir(path.join(root,'docs'),{recursive:true});await fs.writeFile(path.join(root,'docs/package-verification.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
}catch(error){
 const report={version:pkg.version,status:'BLOCKED',installerComplete:false,installer:path.relative(root,installer).split(path.sep).join('/'),passed:checks.length,failed:1,checks,blocker:error.message,scope:'Static verification did not complete. Do not distribute this artifact based on these results.'};
 await fs.mkdir(path.join(root,'docs'),{recursive:true});await fs.writeFile(path.join(root,'docs/package-verification.json'),JSON.stringify(report,null,2)+'\n');console.error(JSON.stringify(report,null,2));process.exitCode=1;
}

async function verifyEmbeddedPayload(){
  const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'gymos-installer-payload-'));
  try{
    const sevenZip=await getPath7za();
    // Read the embedded archive without executing the Setup program.
    await promisify(execFile)(sevenZip,['x','-t7z','-y','-bso0','-bsp0','-o'+temporary,installer],{windowsHide:true,timeout:120000});
    const expected=await payloadFiles(unpacked);
    const actual=await payloadFiles(temporary);
    assert.deepEqual(actual,expected,'Installer payload file list differs from the unpacked build');
    for(const relative of expected){
      const [embedded,unpackedHash]=await Promise.all([
        hashFile(path.join(temporary,relative)),hashFile(path.join(unpacked,relative)),
      ]);
      assert.equal(embedded,unpackedHash,'Installer payload differs: '+relative);
    }
  }finally{
    await fs.rm(temporary,{recursive:true,force:true,maxRetries:2});
  }
}

async function payloadFiles(directory){
  const files=[];
  for(const entry of await fs.readdir(directory,{recursive:true,withFileTypes:true})){
    if(entry.isDirectory())continue;
    const relative=path.relative(directory,path.join(entry.parentPath,entry.name));
    assert.ok(entry.isFile(),'Unexpected payload entry: '+relative);
    files.push(relative);
  }
  return files.sort();
}

async function hashFile(filename){
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(filename))hash.update(chunk);
  return hash.digest('hex');
}
