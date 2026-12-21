import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { openDatabase, type GymDatabase } from './db.ts';
import { createBackup, restoreBackup } from './backups.ts';
import { setOwnerPassword, verifyOwnerPassword } from './auth.ts';
import { createMember } from './members.ts';
import { createPlan, createSubscription, recordPayment, reversePayment, recordCheckin, renewSubscription, listMemberCharges } from './billing.ts';

const tables=['owner_account','gym_settings','members','plans','memberships','charges','payments','attendance','audit_log','schema_migrations'];
function snapshot(db:GymDatabase){return Object.fromEntries(tables.map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all()]));}
function digest(db:GymDatabase){return createHash('sha256').update(JSON.stringify(snapshot(db))).digest('hex');}
async function fixture(db:GymDatabase){
  const password='Release recovery disposable owner 2026!';await setOwnerPassword(db,password);
  db.prepare("UPDATE gym_settings SET gym_name='Recovery QA',phone='+91 90000 10101',reminder_template='Hi {name}, {balance} is pending.' WHERE id=1").run();
  const member=createMember(db,{fullName:'Recovery QA Member',phone:'+91 90000 10102',joinedDate:'2026-10-01',whatsappConsent:true}) as {id:number};
  const plan=createPlan(db,{name:'Monthly QA',durationDays:30,feePaise:150000}) as {id:number};
  const {chargeId}=createSubscription(db,{memberId:member.id,planId:plan.id,startDate:'2026-10-01',expiryDate:'2026-10-31',billingDueDate:'2026-10-25'});
  recordPayment(db,{memberId:member.id,chargeId,amountPaise:50000,method:'cash',paymentDate:'2026-10-25'});
  const correction=recordPayment(db,{memberId:member.id,chargeId,amountPaise:25025,method:'upi',transactionRef:'RECOVERY-QA',paymentDate:'2026-10-25'});
  reversePayment(db,correction.paymentId,'Disposable QA correction');
  recordCheckin(db,member.id,'2026-10-25');renewSubscription(db,member.id,plan.id,'2026-11-01');
  return {password,memberId:member.id,chargeId};
}
async function isolated(run:(folder:string)=>Promise<void>){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'gymos-release-recovery-'));const original=process.env.GYMOS_DB_PATH;
  try{await run(folder);}finally{if(original===undefined)delete process.env.GYMOS_DB_PATH;else process.env.GYMOS_DB_PATH=original;fs.rmSync(folder,{recursive:true,force:true});}
}

test('full backup restores owner, settings, payments, corrections, attendance, renewal and audit rows exactly',async()=>isolated(async folder=>{
  process.env.GYMOS_DB_PATH=path.join(folder,'source','gymos.sqlite');const source=openDatabase();
  let replacement:GymDatabase|undefined;
  try{
    const data=await fixture(source);const expected=digest(source);const backup=await createBackup(source);
    process.env.GYMOS_DB_PATH=path.join(folder,'replacement','gymos.sqlite');replacement=openDatabase();await setOwnerPassword(replacement,'Temporary replacement account 2026!');
    const safety=await restoreBackup(replacement,backup);
    assert.equal(digest(replacement),expected);assert.equal(digest(source),expected);
    assert.equal(await verifyOwnerPassword(replacement,data.password),true);
    assert.equal((listMemberCharges(replacement,data.memberId) as Array<{id:number;balance_paise:number}>).find(row=>row.id===data.chargeId)?.balance_paise,100000);
    const beforeRestore=new Database(safety,{readonly:true});try{assert.equal((beforeRestore.prepare('SELECT COUNT(*) AS n FROM members').get() as {n:number}).n,0);}finally{beforeRestore.close();}
    replacement.close();replacement=openDatabase(process.env.GYMOS_DB_PATH);assert.equal(digest(replacement),expected);assert.equal(replacement.pragma('integrity_check',{simple:true}),'ok');
  }finally{source.close();replacement?.close();}
}));

test('a backup falsely marked current but missing payment_date is rejected before replacing data',async()=>isolated(async folder=>{
  process.env.GYMOS_DB_PATH=path.join(folder,'gymos.sqlite');const db=openDatabase();
  try{await fixture(db);const expected=digest(db);const backup=await createBackup(db);const malformed=new Database(backup);malformed.exec('DROP VIEW IF EXISTS invoice_settlements;ALTER TABLE payments DROP COLUMN payment_date');malformed.close();
    await assert.rejects(()=>restoreBackup(db,backup),/payment_date|incompatible/);assert.equal(digest(db),expected);
  }finally{db.close();}
}));

test('a backup with dangling financial references is rejected without changing current records',async()=>isolated(async folder=>{
  process.env.GYMOS_DB_PATH=path.join(folder,'gymos.sqlite');const db=openDatabase();
  try{await fixture(db);const expected=digest(db);const backup=await createBackup(db);const malformed=new Database(backup);malformed.pragma('foreign_keys=OFF');malformed.prepare('UPDATE payments SET member_id=99999').run();malformed.close();
    await assert.rejects(()=>restoreBackup(db,backup),/invalid references/);assert.equal(digest(db),expected);
  }finally{db.close();}
}));

test('a legacy migration failure during restore leaves the active database unchanged',async()=>isolated(async folder=>{
  process.env.GYMOS_DB_PATH=path.join(folder,'gymos.sqlite');
  const db=openDatabase();
  try{
    const data=await fixture(db);
    const backup=await createBackup(db);
    createMember(db,{fullName:'Member registered after backup',phone:'9000010103',joinedDate:'2026-10-26'});
    const expected=digest(db);
    const legacy=new Database(backup);
    try{
      legacy.exec(`DELETE FROM schema_migrations WHERE version>1;
        DROP INDEX payments_request_key;
        UPDATE payments SET request_key='duplicate-legacy-key';`);
      assert.equal(legacy.pragma('integrity_check',{simple:true}),'ok');
    }finally{legacy.close();}
    await assert.rejects(()=>restoreBackup(db,backup,{requireOwner:true}),/UNIQUE constraint failed/);
    assert.equal(digest(db),expected);
    assert.equal(await verifyOwnerPassword(db,data.password),true);
    assert.equal(fs.readdirSync(folder).some(file=>file.startsWith('.restore-')),false);
  }finally{db.close();}
}));

test('a valid schema 5 backup is staged and upgraded with its owner and ledger intact',async()=>isolated(async folder=>{
  process.env.GYMOS_DB_PATH=path.join(folder,'gymos.sqlite');
  const db=openDatabase();
  try{
    const data=await fixture(db);
    const expected=digest(db);
    const backup=await createBackup(db);
    const legacy=new Database(backup);
    try{
      legacy.exec(`DELETE FROM schema_migrations WHERE version=6;
        DROP TABLE owner_recovery;
        DROP TABLE owner_recovery_limit;
        ALTER TABLE owner_account DROP COLUMN owner_name;
        ALTER TABLE owner_account DROP COLUMN username;`);
    }finally{legacy.close();}
    const expectedBusiness=snapshot(db);
    createMember(db,{fullName:'Newer workspace member',phone:'9000010104',joinedDate:'2026-10-27'});
    const beforeRestore=digest(db);
    assert.notEqual(beforeRestore,expected);
    const safety=await restoreBackup(db,backup,{requireOwner:true});
    const actual=snapshot(db);
    for(const table of tables.filter(name=>name!=='schema_migrations')){
      assert.deepEqual(actual[table],expectedBusiness[table],table);
    }
    assert.equal(await verifyOwnerPassword(db,data.password),true);
    assert.equal(db.pragma('integrity_check',{simple:true}),'ok');
    const safetyDb=new Database(safety,{readonly:true});
    try{assert.equal(digest(safetyDb),beforeRestore);}finally{safetyDb.close();}
  }finally{db.close();}
}));

test('legacy migration creates an exact pre-migration safety copy before adding payment dates',async()=>isolated(async folder=>{
  const file=path.join(folder,'gymos.sqlite');process.env.GYMOS_DB_PATH=file;let db=openDatabase();
  try{await fixture(db);db.exec('DROP VIEW IF EXISTS invoice_settlements;ALTER TABLE payments DROP COLUMN payment_date;DELETE FROM schema_migrations');const legacy=digest(db);db.close();db=openDatabase(file);
    const backup=fs.readdirSync(path.join(folder,'backups')).find(name=>name.startsWith('pre-migration-'));assert.ok(backup);
    const copy=new Database(path.join(folder,'backups',backup!),{readonly:true});try{assert.equal(digest(copy),legacy);}finally{copy.close();}
    assert.ok((db.prepare('PRAGMA table_info(payments)').all() as Array<{name:string}>).some(row=>row.name==='payment_date'));
  }finally{if(db.open)db.close();}
}));
