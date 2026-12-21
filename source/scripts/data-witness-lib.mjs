import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const Database=require('better-sqlite3');
export const BUSINESS_TABLES=['owner_account','gym_settings','members','plans','memberships','charges','payments','attendance','audit_log','offers','membership_offers','credit_allocations','refunds','ledger_requests','membership_terms','membership_freezes'];
export function readFingerprint(file,{legacyOwnerColumns=false}={}){
  const db=new Database(file,{readonly:true,fileMustExist:true});
  try{
    db.pragma('query_only=ON');
    return db.transaction(()=>{
      const tables={};
      for(const table of BUSINESS_TABLES){if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))continue;const columns=legacyOwnerColumns&&table==='owner_account'?'id,salt,password_hash,updated_at':'*';const rows=db.prepare(`SELECT ${columns} FROM ${table} ORDER BY 1`).all();if(['credit_allocations','refunds','ledger_requests','membership_terms','membership_freezes'].includes(table)&&!rows.length)continue;tables[table]={rows:rows.length,sha256:createHash('sha256').update(JSON.stringify(rows)).digest('hex')};}
      const dataSha256=createHash('sha256').update(JSON.stringify(tables)).digest('hex');
      return {dataSha256,tables,integrity:db.pragma('integrity_check',{simple:true})};
    })();
  }finally{db.close();}
}
export function compareWitness(before,after){
  if(before.fingerprint.integrity!=='ok'||after.fingerprint.integrity!=='ok')return {status:'NOT_VERIFIED',reason:'Database integrity did not pass.'};
  if(before.fingerprint.dataSha256!==after.fingerprint.dataSha256)return {status:'CHANGED',reason:'Business records differ from the baseline. This can reflect new edits; it is not by itself proof of data loss.'};
  const newBoot=after.observedAt-after.uptimeSeconds*1000;
  const oldBoot=before.observedAt-before.uptimeSeconds*1000;
  if(newBoot<before.observedAt-10000||newBoot-oldBoot<30000)return {status:'NOT_VERIFIED',reason:'The records match, but a later Windows boot has not been established from OS uptime.'};
  return {status:'PASS',reason:'All business-table fingerprints match after a later OS boot inferred from system uptime.'};
}
