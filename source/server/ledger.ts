import type {GymDatabase} from './db.ts';
import {businessDate,isIsoDate} from '../shared/business.ts';
import {readSettings} from './settings.ts';
import {createHash} from 'node:crypto';
import {parsePolicy} from '../shared/policies.ts';
export function audit(db:GymDatabase,action:string,entity:string,id:number,before:unknown,after:unknown){db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,before_json,after_json) VALUES('Owner',?,?,?,?,?)").run(action,entity,String(id),JSON.stringify(before),JSON.stringify(after));}
function amount(n:number){if(!Number.isSafeInteger(n)||n<=0)throw new Error('Enter a positive whole number of paise.');}
function identified(db:GymDatabase,kind:string,input:unknown,key:string,run:()=>unknown){
  if(!/^[A-Za-z0-9-]{10,100}$/.test(key))throw new Error('Reopen the form to identify this transaction.');
  const hash=createHash('sha256').update(JSON.stringify(input)).digest('hex');
  return db.transaction(()=>{const prior=db.prepare('SELECT * FROM ledger_requests WHERE request_key=?').get(key) as {kind:string;request_hash:string;result_json:string}|undefined;
    if(prior){if(prior.kind!==kind||prior.request_hash!==hash)throw new Error('This request was already used with different details.');return JSON.parse(prior.result_json);}
    const result=run();db.prepare('INSERT INTO ledger_requests VALUES(?,?,?,?)').run(key,kind,hash,JSON.stringify(result));return result;})();
}
export function advanceBalance(db:GymDatabase,id:number){return (db.prepare(`SELECT p.amount_paise-COALESCE((SELECT SUM(amount_paise) FROM credit_allocations WHERE advance_id=p.id AND reversed_at IS NULL),0)-COALESCE((SELECT SUM(amount_paise) FROM refunds WHERE payment_id=p.id AND reversed_at IS NULL),0) AS value FROM payments p WHERE p.id=? AND p.charge_id IS NULL AND p.reversed_at IS NULL`).get(id) as {value:number}|undefined)?.value??0;}
export function chargeBalance(db:GymDatabase,id:number){const row=db.prepare('SELECT c.amount_paise-COALESCE((SELECT SUM(amount_paise) FROM invoice_settlements WHERE charge_id=c.id),0) AS value FROM charges c WHERE c.id=?').get(id) as {value:number}|undefined;if(!row)throw new Error('Invoice not found.');return row.value;}
export function allocateAdvance(db:GymDatabase,input:{advanceId:number;chargeId:number;amountPaise:number;requestKey:string}){
  const {advanceId,chargeId,amountPaise,requestKey}=input;amount(amountPaise);
  return identified(db,'allocate',{advanceId,chargeId,amountPaise},requestKey,()=>{
    const p=db.prepare('SELECT p.*,m.archived_at FROM payments p JOIN members m ON m.id=p.member_id WHERE p.id=? AND p.charge_id IS NULL AND p.reversed_at IS NULL').get(advanceId) as {member_id:number;archived_at:string|null}|undefined;
    const c=db.prepare('SELECT member_id FROM charges WHERE id=?').get(chargeId) as {member_id:number}|undefined;
    if(!p||!c||p.member_id!==c.member_id)throw new Error('Select an invoice belonging to the same member as this advance.');
    if(p.archived_at)throw new Error('Restore the archived member before allocating credit.');
    if(amountPaise>advanceBalance(db,advanceId)||amountPaise>chargeBalance(db,chargeId))throw new Error('Allocation exceeds available credit or invoice balance.');
    const r=db.prepare('INSERT INTO credit_allocations(advance_id,charge_id,amount_paise,allocation_date) VALUES(?,?,?,?)').run(advanceId,chargeId,amountPaise,businessDate(readSettings(db).timezone));const id=Number(r.lastInsertRowid);audit(db,'allocate','advance',id,null,input);return {id};
  });
}
export function reverseAllocation(db:GymDatabase,input:{id:number;reason:string;requestKey:string}){
  const reason=input.reason?.trim();if(!reason||reason.length>500)throw new Error('Enter a correction reason of up to 500 characters.');
  return identified(db,'allocation-correction',{id:input.id,reason},input.requestKey,()=>{const before=db.prepare('SELECT * FROM credit_allocations WHERE id=? AND reversed_at IS NULL').get(input.id);if(!before)throw new Error('Active allocation not found.');db.prepare('UPDATE credit_allocations SET reversed_at=CURRENT_TIMESTAMP,reversal_reason=? WHERE id=?').run(reason,input.id);audit(db,'reverse_allocation','advance',input.id,before,{reason});return {reversed:true};});
}
export function refundPayment(db:GymDatabase,input:{paymentId:number;amountPaise:number;refundDate:string;reason:string;requestKey:string}){
  const {paymentId,amountPaise,refundDate,requestKey}=input,reason=input.reason?.trim();amount(amountPaise);
  if(!reason||reason.length>500)throw new Error('Enter a refund reason of up to 500 characters.');
  if(!isIsoDate(refundDate)||refundDate>businessDate(readSettings(db).timezone))throw new Error('Choose an actual refund date on or before today.');
  return identified(db,'refund',{paymentId,amountPaise,refundDate,reason},requestKey,()=>{
    const p=db.prepare('SELECT * FROM payments WHERE id=? AND reversed_at IS NULL').get(paymentId) as {charge_id:number|null;amount_paise:number;payment_date:string}|undefined;if(!p)throw new Error('Active received payment not found.');
    if(refundDate<p.payment_date)throw new Error('Refund date cannot precede the original receipt.');
    const refunded=(db.prepare('SELECT COALESCE(SUM(amount_paise),0) AS n FROM refunds WHERE payment_id=? AND reversed_at IS NULL').get(paymentId) as {n:number}).n;
    if(amountPaise>(p.charge_id===null?advanceBalance(db,paymentId):p.amount_paise-refunded))throw new Error('Refund exceeds the unrefunded payment or unallocated advance.');
    const r=db.prepare('INSERT INTO refunds(payment_id,amount_paise,refund_date,reason) VALUES(?,?,?,?)').run(paymentId,amountPaise,refundDate,reason);const id=Number(r.lastInsertRowid);audit(db,'refund','payment',paymentId,p,{id,amountPaise,refundDate,reason});return {id};
  });
}
export function ledgerHistory(db:GymDatabase,memberId?:number){
  const payments=db.prepare(`SELECT p.*,m.full_name,m.member_code,m.archived_at,COALESCE(c.description,'Unallocated advance') AS description,COALESCE((SELECT SUM(amount_paise) FROM refunds WHERE payment_id=p.id AND reversed_at IS NULL),0) AS refunded_paise FROM payments p JOIN members m ON m.id=p.member_id LEFT JOIN charges c ON c.id=p.charge_id ${memberId?'WHERE p.member_id=?':''} ORDER BY p.id DESC`).all(...(memberId?[memberId]:[])) as Array<Record<string,any>> as Array<Record<string,any>>;
  return {payments:payments.map((p):Record<string,any>=>({...p,available_paise:p.charge_id===null?advanceBalance(db,p.id):0})),allocations:db.prepare(`SELECT a.*,p.member_id,m.full_name,c.description FROM credit_allocations a JOIN payments p ON p.id=a.advance_id JOIN members m ON m.id=p.member_id JOIN charges c ON c.id=a.charge_id ${memberId?'WHERE p.member_id=?':''} ORDER BY a.id DESC`).all(...(memberId?[memberId]:[])) as Array<Record<string,any>>,refunds:db.prepare(`SELECT r.*,p.member_id,m.full_name FROM refunds r JOIN payments p ON p.id=r.payment_id JOIN members m ON m.id=p.member_id ${memberId?'WHERE p.member_id=?':''} ORDER BY r.id DESC`).all(...(memberId?[memberId]:[])) as Array<Record<string,any>>};
}
export function reverseRefund(db:GymDatabase,input:{id:number;reason:string;requestKey:string}){
  const reason=input.reason?.trim();if(!reason||reason.length>500)throw new Error('Enter a refund-correction reason of up to 500 characters.');
  return identified(db,'refund-correction',{id:input.id,reason},input.requestKey,()=>{
    const r=db.prepare('SELECT r.*,p.charge_id FROM refunds r JOIN payments p ON p.id=r.payment_id WHERE r.id=? AND r.reversed_at IS NULL').get(input.id) as {amount_paise:number;charge_id:number|null}|undefined;
    if(!r)throw new Error('Active refund not found.');
    if(r.charge_id!==null&&r.amount_paise>chargeBalance(db,r.charge_id))throw new Error('Correcting this refund would overpay the invoice. Review later receipts or allocations first.');
    db.prepare('UPDATE refunds SET reversed_at=CURRENT_TIMESTAMP,reversal_reason=? WHERE id=?').run(reason,input.id);audit(db,'correct_refund','refund',input.id,r,{reason});return {reversed:true};
  });
}
export function validateLedger(db:GymDatabase){
  const schema=(db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM schema_migrations').get() as {v:number}).v;if(schema<5)return;
  for(const t of db.prepare('SELECT policy_json FROM membership_terms').all() as Array<{policy_json:string}>)parsePolicy(t.policy_json);
  for(const f of db.prepare('SELECT * FROM membership_freezes').all() as Array<{policy_json:string;start_date:string;resume_due:string;resumed_on:string|null;original_expiry:string}>){parsePolicy(f.policy_json);if(!isIsoDate(f.start_date)||!isIsoDate(f.resume_due)||!isIsoDate(f.original_expiry)||f.resume_due<=f.start_date||f.resumed_on&&(!isIsoDate(f.resumed_on)||f.resumed_on<f.start_date))throw new Error('Invalid freeze dates in backup.');}
  if(db.prepare('SELECT 1 FROM refunds r JOIN payments p ON p.id=r.payment_id WHERE r.refund_date<p.payment_date LIMIT 1').get())throw new Error('A refund precedes its receipt in this backup.');
  if(db.prepare(`SELECT 1 FROM credit_allocations a JOIN payments p ON p.id=a.advance_id JOIN charges c ON c.id=a.charge_id WHERE p.charge_id IS NOT NULL OR p.member_id<>c.member_id OR a.amount_paise<=0 LIMIT 1`).get())throw new Error('Invalid advance allocations in backup.');
  if(db.prepare('SELECT 1 FROM charges c WHERE c.amount_paise<COALESCE((SELECT SUM(amount_paise) FROM invoice_settlements WHERE charge_id=c.id),0) LIMIT 1').get())throw new Error('Backup overallocates an invoice.');
  for(const p of db.prepare('SELECT id,charge_id,amount_paise,reversed_at FROM payments').all() as Array<{id:number;charge_id:number|null;amount_paise:number;reversed_at:string|null}>){const refunded=(db.prepare('SELECT COALESCE(SUM(amount_paise),0) AS n FROM refunds WHERE payment_id=? AND reversed_at IS NULL').get(p.id) as {n:number}).n;if(refunded>p.amount_paise||p.reversed_at&&refunded||p.charge_id===null&&(p.reversed_at?db.prepare('SELECT 1 FROM credit_allocations WHERE advance_id=? AND reversed_at IS NULL').get(p.id):advanceBalance(db,p.id)<0))throw new Error('Invalid credit/refund balance in backup.');}
}
