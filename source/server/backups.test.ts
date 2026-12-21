import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createBackup, listBackups, restoreBackup } from './backups.ts';
import { openDatabase } from './db.ts';
import { createMember, listMembers } from './members.ts';
import { setOwnerPassword, verifyOwnerPassword } from './auth.ts';

test('an ownerless backup cannot replace a signed-in workspace',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'gymos-ownerless-'));
  const oldPath=process.env.GYMOS_DB_PATH;
  process.env.GYMOS_DB_PATH=path.join(directory,'gymos.sqlite');
  const db=openDatabase();
  try {
    const ownerless=await createBackup(db,'daily');
    const password='Disposable backup owner password';
    await setOwnerPassword(db,password);
    createMember(db,{fullName:'Current Fictional Member',phone:'9000055556',joinedDate:'2026-10-25'});
    await assert.rejects(restoreBackup(db,ownerless,{requireOwner:true}),/before an owner account was set up/);
    assert.equal(await verifyOwnerPassword(db,password),true);
    assert.equal(listMembers(db).length,1);
    assert.equal(listBackups().length,1);
    assert.equal(await createBackup(db,'daily'),ownerless);
    await restoreBackup(db,ownerless,{requireOwner:true});
    assert.equal(await verifyOwnerPassword(db,password),true);
    assert.equal(listMembers(db).length,1);
  } finally {
    db.close();
    if(oldPath===undefined)delete process.env.GYMOS_DB_PATH;else process.env.GYMOS_DB_PATH=oldPath;
    fs.rmSync(directory,{recursive:true,force:true});
  }
});

test('backup restore restores committed member data and keeps a pre-restore safety copy',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'gymos-restore-'));
  const file=path.join(directory,'gymos.sqlite');
  const oldPath=process.env.GYMOS_DB_PATH;
  process.env.GYMOS_DB_PATH=file;
  const db=openDatabase(file);
  try{
    createMember(db,{fullName:'Persistent Member',phone:'+91 98765 43210',joinedDate:'2026-10-25'});
    const backup=await createBackup(db,'manual');
    assert.deepEqual(fs.readdirSync(path.dirname(backup)),[path.basename(backup)]);
    createMember(db,{fullName:'Later Member',phone:'+91 98765 43211',joinedDate:'2026-10-25'});
    const safety=await restoreBackup(db,backup);
    assert.equal((listMembers(db) as Array<{full_name:string}>).length,1);
    assert.equal((listMembers(db) as Array<{full_name:string}>)[0]?.full_name,'Persistent Member');
    assert.equal(fs.existsSync(safety),true);
    assert.equal(listBackups().some(x=>x.filename===path.basename(backup)),true);
  }finally{
    db.close();
    if(oldPath===undefined)delete process.env.GYMOS_DB_PATH;else process.env.GYMOS_DB_PATH=oldPath;
    fs.rmSync(directory,{recursive:true,force:true});
  }
});

test('manual backups made in the same second are distinct and independently restorable',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'gymos-backup-unique-'));const oldPath=process.env.GYMOS_DB_PATH;process.env.GYMOS_DB_PATH=path.join(directory,'gymos.sqlite');const db=openDatabase();
  try{createMember(db,{fullName:'First',phone:'+91 90000 33333',joinedDate:'2026-10-25'});const first=await createBackup(db);createMember(db,{fullName:'Second',phone:'+91 90000 33334',joinedDate:'2026-10-25'});const second=await createBackup(db);assert.notEqual(first,second);await restoreBackup(db,first);assert.equal(listMembers(db).length,1);await restoreBackup(db,second);assert.equal(listMembers(db).length,2);}finally{db.close();if(oldPath===undefined)delete process.env.GYMOS_DB_PATH;else process.env.GYMOS_DB_PATH=oldPath;fs.rmSync(directory,{recursive:true,force:true});}
});

test('corrupt and future-version backups are rejected before replacing current records',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'gymos-backup-reject-'));const oldPath=process.env.GYMOS_DB_PATH;process.env.GYMOS_DB_PATH=path.join(directory,'gymos.sqlite');const db=openDatabase();
  try{createMember(db,{fullName:'Keep Me',phone:'+91 90000 55555',joinedDate:'2026-10-25'});const corrupt=path.join(directory,'corrupt.sqlite');fs.writeFileSync(corrupt,'not a database');await assert.rejects(()=>restoreBackup(db,corrupt));const future=path.join(directory,'future.sqlite');const newer=openDatabase(future);newer.prepare('INSERT INTO schema_migrations(version) VALUES(99)').run();newer.close();await assert.rejects(()=>restoreBackup(db,future),/newer app version/);assert.equal((listMembers(db) as Array<{full_name:string}>)[0]?.full_name,'Keep Me');}finally{db.close();if(oldPath===undefined)delete process.env.GYMOS_DB_PATH;else process.env.GYMOS_DB_PATH=oldPath;fs.rmSync(directory,{recursive:true,force:true});}
});

test('backup restores into an independent replacement-laptop data directory',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'gymos-replacement-'));const oldPath=process.env.GYMOS_DB_PATH;const oldFile=path.join(directory,'old','gymos.sqlite');process.env.GYMOS_DB_PATH=oldFile;const oldDb=openDatabase();createMember(oldDb,{fullName:'Transferred Member',phone:'+91 90000 66666',joinedDate:'2026-10-25'});const backup=await createBackup(oldDb);oldDb.close();process.env.GYMOS_DB_PATH=path.join(directory,'replacement','gymos.sqlite');const replacement=openDatabase();
  try{await restoreBackup(replacement,backup);assert.equal((listMembers(replacement) as Array<{full_name:string}>)[0]?.full_name,'Transferred Member');assert.equal(replacement.pragma('integrity_check',{simple:true}),'ok');}finally{replacement.close();if(oldPath===undefined)delete process.env.GYMOS_DB_PATH;else process.env.GYMOS_DB_PATH=oldPath;fs.rmSync(directory,{recursive:true,force:true});}
});
