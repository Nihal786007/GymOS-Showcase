import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {openDatabase,type GymDatabase} from './db.ts';
import {readSettings,saveSettings} from './settings.ts';
import {freshSetup,saveSetupDraft,beginGuidedSetup,advanceSetup,finishSetup} from './onboarding.ts';
import {setOwnerPassword,verifyOwnerPassword} from './auth.ts';
import {createMember} from './members.ts';
import {createPlan,createSubscription,recordPayment,recordCheckin} from './billing.ts';
import {restoreBackup} from './backups.ts';
import {THEMES,resolveTheme,contrast} from '../shared/themes.ts';

function financial(db:GymDatabase){return Object.fromEntries(['members','plans','memberships','charges','payments','attendance'].map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY id`).all()]));}
function example(db:GymDatabase){const member=createMember(db,{fullName:'Fictional universal member',phone:'9000011122',joinedDate:'2026-10-01'}) as {id:number};const plan=createPlan(db,{name:'Owner quarterly plan',durationUnit:'months',durationValue:3,feePaise:400000}) as {id:number};const subscription=createSubscription(db,{memberId:member.id,planId:plan.id,startDate:'2026-10-01',expiryDate:'2026-12-31',billingDueDate:'2026-10-03'});return {member,plan,subscription};}

test('all six themes meet normal-text contrast for accent and button label',()=>{
  assert.equal(THEMES.length,6);for(const theme of THEMES){const value=resolveTheme(theme.id);assert.ok(value.contrast>=4.5);assert.ok(contrast(value.accent,value.ink)>=4.5);}
  assert.throws(()=>resolveTheme('unknown'),/supported theme/);
  assert.throws(()=>resolveTheme('clean-light','#ffffff'),/4.5/);
  assert.throws(()=>resolveTheme('midnight-lime','#121714'),/4.5/);
  assert.throws(()=>resolveTheme('royal-blue','red'),/six-digit/);
});

test('gym branding, themes and preferences persist without repricing any agreement or receipt',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gymos-universal-'));const file=path.join(dir,'gymos.sqlite');let db=openDatabase(file);
  try{const {member,subscription}=example(db);recordPayment(db,{memberId:member.id,chargeId:subscription.chargeId,amountPaise:100000,method:'cash'});recordCheckin(db,member.id);const before=financial(db);
    saveSettings(db,{gym_name:'Independent customer gym',tagline:'Strength for everyone',theme_preset:'clean-light',accent_color:'#185ac7',payment_methods:'cash,bank_transfer',due_offset_days:'7',whatsapp_reminders:'disabled'});
    assert.deepEqual(financial(db),before);db.close();db=openDatabase(file);const settings=readSettings(db);assert.equal(settings.theme_preset,'clean-light');assert.equal(settings.gym_name,'Independent customer gym');assert.equal(settings.due_offset_days,'7');assert.equal(settings.tagline,'Strength for everyone');assert.deepEqual(financial(db),before);
  }finally{db.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('invalid preferences reject atomically and do not alter existing settings',()=>{
  const db=openDatabase(':memory:');try{const before=readSettings(db);for(const input of [{accent_color:'#000000'},{payment_methods:''},{payment_methods:'cash,cash'},{payment_methods:'crypto'},{due_offset_days:'-1'},{due_offset_days:'366'},{whatsapp_reminders:'automatic'}]){assert.throws(()=>saveSettings(db,input));assert.deepEqual(readSettings(db),before);}}finally{db.close();}
});

test('disabled payment methods reject new receipts but a committed retry remains idempotent',()=>{
  const db=openDatabase(':memory:');try{const {member,subscription}=example(db);const input={memberId:member.id,chargeId:subscription.chargeId,amountPaise:100000,method:'upi' as const,requestKey:'universal-payment-retry'};const first=recordPayment(db,input);saveSettings(db,{payment_methods:'cash'});assert.deepEqual(recordPayment(db,input),first);assert.throws(()=>recordPayment(db,{...input,requestKey:'another-universal-payment'}),/disabled/);assert.equal((db.prepare('SELECT COUNT(*) AS n FROM payments').get() as {n:number}).n,1);}finally{db.close();}
});

test('fresh setup draft resumes after close and never stores password fields',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gymos-setup-'));const file=path.join(dir,'gymos.sqlite');let db=openDatabase(file);
  try{saveSetupDraft(db,{step:'contact',gym_name:'Customer A only',tagline:'Local strength',password:'DO-NOT-STORE-THIS-SECRET'});db.close();db=openDatabase(file);assert.equal(freshSetup(db).onboarding_step,'contact');assert.equal(readSettings(db).gym_name,'Customer A only');assert.ok(!JSON.stringify(db.prepare('SELECT * FROM gym_settings').get()).includes('DO-NOT-STORE'));
    await setOwnerPassword(db,'Fictional owner setup password');beginGuidedSetup(db);assert.throws(()=>freshSetup(db),/already exists/);assert.throws(()=>saveSetupDraft(db,{step:'gym',gym_name:'Intruder'}),/already exists/);assert.equal(readSettings(db).gym_name,'Customer A only');
  }finally{db.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('existing customer defaults skip onboarding; a second clean database contains no first customer data',async()=>{
  const a=openDatabase(':memory:'),b=openDatabase(':memory:');try{await setOwnerPassword(a,'Existing fictional owner account');saveSettings(a,{gym_name:'Customer A only'});example(a);assert.equal(readSettings(a).onboarding_step,'complete');assert.throws(()=>advanceSetup(a,{step:'gym'}),/already set up/);assert.equal(readSettings(b).gym_name,'Your gym');assert.equal((b.prepare('SELECT COUNT(*) AS n FROM members').get() as {n:number}).n,0);assert.equal(await verifyOwnerPassword(b,'Existing fictional owner account'),false);}finally{a.close();b.close();}
});

test('guided setup enforces review, plan and backup acknowledgement; completed snapshot restores independently',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gymos-guided-'));const original=process.env.GYMOS_DB_PATH;const file=path.join(dir,'source','gymos.sqlite');process.env.GYMOS_DB_PATH=file;const db=openDatabase(file);let restored:GymDatabase|undefined;
  try{saveSetupDraft(db,{step:'owner',gym_name:'Fictional complete gym'});await setOwnerPassword(db,'Fictional complete owner password');beginGuidedSetup(db);
    assert.throws(()=>advanceSetup(db,{step:'review'}),/current setup/);await assert.rejects(()=>finishSetup(db,true),/Review/);
    for(const step of ['plans','payments','dates','reminders','backup','review'])advanceSetup(db,{step});
    await assert.rejects(()=>finishSetup(db,true),/plan/);createPlan(db,{name:'Custom customer plan',durationDays:7,feePaise:12345});await assert.rejects(()=>finishSetup(db,false),/Confirm/);
    const result=await finishSetup(db,true);assert.equal(result.settings.onboarding_step,'complete');assert.ok(fs.existsSync(result.backup));
    process.env.GYMOS_DB_PATH=path.join(dir,'replacement','gymos.sqlite');restored=openDatabase();await restoreBackup(restored,result.backup);assert.equal(readSettings(restored).onboarding_step,'complete');assert.equal(readSettings(restored).gym_name,'Fictional complete gym');assert.equal(await verifyOwnerPassword(restored,'Fictional complete owner password'),true);
  }finally{db.close();restored?.close();if(original===undefined)delete process.env.GYMOS_DB_PATH;else process.env.GYMOS_DB_PATH=original;fs.rmSync(dir,{recursive:true,force:true});}
});

test('failed setup backup leaves setup resumable instead of falsely reporting completion',async()=>{
  const db=openDatabase(':memory:');try{saveSetupDraft(db,{step:'owner',gym_name:'Fictional no disk gym'});await setOwnerPassword(db,'Fictional no disk owner password');beginGuidedSetup(db);example(db);for(const step of ['plans','payments','dates','reminders','backup','review'])advanceSetup(db,{step});await assert.rejects(()=>finishSetup(db,true),/file-backed/);assert.equal(readSettings(db).onboarding_step,'review');}finally{db.close();}
});
