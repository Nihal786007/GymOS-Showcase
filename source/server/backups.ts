import {validateLedger} from './ledger.ts';
import {readSettings} from './settings.ts';
import {validateOfferBackup} from './offers.ts';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { GymDatabase } from './db.ts';
import { defaultDatabasePath, assertSupportedSchema, runMigrations } from './db.ts';

export function backupDirectory() {
  return path.join(path.dirname(process.env.GYMOS_DB_PATH ?? defaultDatabasePath()), 'backups');
}
function dateStamp(db:GymDatabase) { return new Intl.DateTimeFormat('en-CA',{timeZone:readSettings(db).timezone}).format(new Date()); }
function timeStamp(db:GymDatabase) { return new Intl.DateTimeFormat('en-GB',{timeZone:readSettings(db).timezone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date()).replaceAll(':','-'); }

export async function createBackup(db: GymDatabase, kind: 'daily'|'manual'|'pre-restore' = 'manual') {
  if (db.memory || db.name === ':memory:') throw new Error('Backups need a file-backed gym database.');
  const directory=backupDirectory();fs.mkdirSync(directory,{recursive:true});
  const prefix=kind==='daily'?`daily-${dateStamp(db)}`:`${kind}-${dateStamp(db)}-${timeStamp(db)}-${randomUUID()}`;
  const destination=path.join(directory,`${prefix}.sqlite`);
  if(kind==='daily'&&fs.existsSync(destination)){
    try {validateBackup(destination,true);return destination;}
    catch(error){if(!(error instanceof OwnerlessBackupError))throw error;}
  }
  const pending=path.join(directory,`.pending-${randomUUID()}.sqlite`);
  try{
    await db.backup(pending);
    const sanitized=new Database(pending,{fileMustExist:true});
    try{
      sanitized.pragma('journal_mode = DELETE');
      sanitized.exec('PRAGMA secure_delete=ON; DELETE FROM owner_recovery; DELETE FROM owner_recovery_limit; VACUUM;');
    }finally{sanitized.close();}
    validateBackup(pending);
    for(let attempt=0;;attempt++){
      try{await fs.promises.rename(pending,destination);break;}
      catch(error){if(attempt>=4||!['EPERM','EBUSY','EACCES'].includes((error as NodeJS.ErrnoException).code??''))throw error;await new Promise(resolve=>setTimeout(resolve,100));}
    }
  }
  finally{await removeTemporaryBackup(pending);}
  return destination;
}

function isBackupName(name:string) {
  return !name.startsWith('uploaded-')&&/^[a-z-]+-\d{4}-\d{2}-\d{2}.*\.sqlite$/.test(name);
}

export function listBackups() {
  const directory=backupDirectory();if(!fs.existsSync(directory))return [];
  return fs.readdirSync(directory,{withFileTypes:true}).filter(x=>x.isFile()&&isBackupName(x.name))
    .map(x=>{const file=path.join(directory,x.name);const stat=fs.statSync(file);return {filename:x.name,sizeBytes:stat.size,createdAt:stat.mtime.toISOString()};})
    .sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
}

export function resolveBackup(filename:string) {
  if(path.basename(filename)!==filename||!isBackupName(filename))throw new Error('Choose a backup file from the backup folder.');
  const file=path.join(backupDirectory(),filename);
  if(!fs.existsSync(file))throw new Error('Backup file not found.');
  return file;
}

class OwnerlessBackupError extends Error {}

export async function removeTemporaryBackup(file:string) {
  const outcomes=await Promise.allSettled(['','-wal','-shm','-journal'].map(suffix=>fs.promises.rm(file+suffix,{force:true})));
  if(outcomes.some(outcome=>outcome.status==='rejected')){
    console.error('Could not remove a temporary backup file. Check local workspace storage permissions.');
  }
}

function validateBackup(file:string,requireOwner=false) {
  const source=new Database(file,{readonly:true,fileMustExist:true});
  try {
    const integrity=source.pragma('integrity_check') as Array<{integrity_check:string}>;
    if(integrity.length!==1||integrity[0]?.integrity_check!=='ok')throw new Error('This backup failed its SQLite integrity check.');
    const tables=source.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{name:string}>;
    const required=['owner_account','gym_settings','members','plans','memberships','charges','payments','attendance','audit_log'];
    if(required.some(name=>!tables.some(table=>table.name===name)))throw new Error('This file is not a complete GymOS Manager backup.');
    assertSupportedSchema(source);
    readSettings(source);
    validateOfferBackup(source);validateLedger(source);
    if((source.pragma('foreign_key_check') as unknown[]).length)throw new Error('This backup contains invalid references and cannot be restored.');
    const requiredColumns:Record<string,string[]>={owner_account:['id','salt','password_hash','updated_at'],gym_settings:['id','gym_name','phone','reminder_template','currency'],members:['id','member_code','full_name','phone','email','joined_date','notes','whatsapp_consent','archived_at','created_at','updated_at'],plans:['id','name','duration_days','fee_paise','description','archived_at'],memberships:['id','member_id','plan_id','plan_name','start_date','expiry_date','billing_due_date','fee_paise','discount_paise','state','created_at'],charges:['id','member_id','membership_id','description','amount_paise','due_date','created_at'],payments:['id','member_id','charge_id','amount_paise','method','transaction_ref','note','recorded_by','reversed_at','reversal_reason','created_at'],attendance:['id','member_id','checkin_at','visit_date','note'],audit_log:['id','actor','action','entity','entity_id','before_json','after_json','created_at']};
    for(const [table,columns] of Object.entries(requiredColumns)){
      const available=new Set((source.prepare(`PRAGMA table_info(${table})`).all() as Array<{name:string}>).map(row=>row.name));
      if(columns.some(column=>!available.has(column)))throw new Error(`This backup has an incompatible ${table} table. No records were replaced.`);
    }
    if(requireOwner&&!source.prepare('SELECT 1 FROM owner_account WHERE id=1').get()){
      throw new OwnerlessBackupError('This backup was made before an owner account was set up. Choose a newer backup.');
    }
  } finally { source.close(); }
}

export async function restoreBackup(db:GymDatabase,file:string,{requireOwner=false}={}) {
  if(db.memory||db.name===':memory:')throw new Error('Restore needs a file-backed gym database.');
  if(path.resolve(db.name)===path.resolve(file))throw new Error('Choose a backup file, not the active database.');
  validateBackup(file,requireOwner);
  const pending=path.join(path.dirname(db.name),`.restore-${randomUUID()}.sqlite`);
  try {
    const source=new Database(file,{readonly:true,fileMustExist:true});
    try {await source.backup(pending);} finally {source.close();}
    const staged=new Database(pending,{fileMustExist:true});
    try {
      staged.pragma('foreign_keys = ON');
      runMigrations(staged);
      staged.exec('PRAGMA secure_delete=ON; DELETE FROM owner_recovery; DELETE FROM owner_recovery_limit; VACUUM;');
    } finally {staged.close();}
    validateBackup(pending,requireOwner);

    const safety=await createBackup(db,'pre-restore');
    const verified=new Database(pending,{readonly:true,fileMustExist:true});
    try {await verified.backup(db.name);} finally {verified.close();}
    return safety;
  } finally {
    await removeTemporaryBackup(pending);
  }
}

export function startDailyBackupScheduler(db:GymDatabase) {
  let stopped=false;
  let current=Promise.resolve();
  const run=()=>{if(stopped)return;current=current.then(async()=>{try{
    if(db.prepare('SELECT 1 FROM owner_account WHERE id=1').get())await createBackup(db,'daily');
  }catch(error){console.error('Daily gym database backup failed:',error);}});};
  void run();
  const timer=setInterval(()=>void run(),60*60*1000);
  return async()=>{stopped=true;clearInterval(timer);await current;};
}
