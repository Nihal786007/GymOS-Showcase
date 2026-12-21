import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import {openDatabase} from './db.ts';
import {createMember} from './members.ts';
import {createBackup,restoreBackup} from './backups.ts';
import {createSession,validSession,setOwnerPassword,verifyOwnerPassword,regenerateRecoveryCodes,recoverOwnerPassword,RecoveryLimitError} from './auth.ts';

const oldPassword='Fictional original owner passphrase';
const newPassword='Fictional replacement owner passphrase';

test('recovery has one winner, revokes sessions and leaves business rows intact',async()=>{
  const db=openDatabase(':memory:');
  try{
    const codes=(await setOwnerPassword(db,oldPassword,{name:'Fictional Owner',username:'fixture.owner',recovery:true}))!;
    assert.equal(new Set(codes).size,8);
    assert.equal(await verifyOwnerPassword(db,oldPassword,''),false);
    assert.equal(await verifyOwnerPassword(db,oldPassword,'fixture.owner'),true);
    createMember(db,{fullName:'Fictional Member',phone:'9000010002',joinedDate:'2026-10-01'});
    const members=db.prepare('SELECT * FROM members').all();
    const token=createSession();
    const attempts=await Promise.allSettled([recoverOwnerPassword(db,codes[0]!,newPassword),recoverOwnerPassword(db,codes[0]!,newPassword)]);
    assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
    assert.equal(validSession(token),false);
    await assert.rejects(recoverOwnerPassword(db,codes[0]!,oldPassword),/already been used/);
    assert.equal(await verifyOwnerPassword(db,oldPassword,'fixture.owner'),false);
    assert.equal(await verifyOwnerPassword(db,newPassword,'fixture.owner'),true);
    assert.deepEqual(db.prepare('SELECT * FROM members').all(),members);
    await assert.rejects(regenerateRecoveryCodes(db,oldPassword),/incorrect/);
    const next=await regenerateRecoveryCodes(db,newPassword);
    await assert.rejects(recoverOwnerPassword(db,codes[1]!,oldPassword),/already been used/);
    await recoverOwnerPassword(db,next[0]!,oldPassword);
  }finally{db.close();}
});

test('recovery throttling survives restart and backup exports omit recovery verifiers',async()=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'gymos-owner-recovery-'));
  const file=path.join(folder,'gymos.sqlite');
  const oldEnv=process.env.GYMOS_DB_PATH;
  process.env.GYMOS_DB_PATH=file;
  let db=openDatabase(file);
  try{
    await setOwnerPassword(db,oldPassword);
    const codes=await regenerateRecoveryCodes(db,oldPassword);
    for(let i=0;i<5;i++)await assert.rejects(recoverOwnerPassword(db,'invalid',newPassword,1000),/unavailable/);
    db.close();db=openDatabase(file);
    await assert.rejects(recoverOwnerPassword(db,codes[0]!,newPassword,1001),RecoveryLimitError);
    const backup=await createBackup(db);
    const copy=new Database(backup,{readonly:true});
    try{assert.deepEqual(copy.prepare('SELECT * FROM owner_recovery').all(),[]);}
    finally{copy.close();}
    await recoverOwnerPassword(db,codes[0]!,newPassword,301001);
    await restoreBackup(db,backup);
    assert.equal(await verifyOwnerPassword(db,oldPassword,''),true);
    await assert.rejects(recoverOwnerPassword(db,codes[1]!,newPassword),/unavailable/);
  }finally{
    if(db.open)db.close();
    if(oldEnv===undefined)delete process.env.GYMOS_DB_PATH;else process.env.GYMOS_DB_PATH=oldEnv;
    fs.rmSync(folder,{recursive:true,force:true});
  }
});
