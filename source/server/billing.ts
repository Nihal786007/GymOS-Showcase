import {snapshotTerms,attendanceAllowed,resumeFreeze} from './policies.ts';
import {advanceBalance} from './ledger.ts';
import {listMembers} from './members.ts';
import {renewalStart,periodStatus,expiresWithinWeek,type Period} from '../shared/member-status.ts';
import {readSettings} from './settings.ts';
import {businessDate,isIsoDate,formatBusinessMoney} from '../shared/business.ts';
import type { GymDatabase } from './db.ts';
import {membershipExpiry,type DurationUnit,type CatalogPlan} from '../shared/membership.ts';
import {quoteOffers} from './offers.ts';
import {createHash} from 'node:crypto';

export type PlanInput = { name: string; durationDays?: number; durationUnit?:DurationUnit;durationValue?:number;joiningFeePaise?:number;feePaise: number; description?: string };
export type SubscriptionInput = { memberId: number; planId?: number; planName?: string; startDate: string; expiryDate: string; billingDueDate: string; feePaise?: number; discountPaise?: number;offerIds?:number[];eligibilityConfirmed?:boolean;discountReason?:string;includeJoiningFee?:boolean;requestKey?:string;expectedPayablePaise?:number;catalogDurationUnit?:DurationUnit;catalogDurationValue?:number;dateOverrideReason?:string };
export type PaymentInput = { memberId: number; chargeId?: number; amountPaise: number; method: 'cash'|'upi'|'bank_transfer'|'card'|'other'; transactionRef?: string; note?: string; paymentDate?: string; requestKey?:string;advance?:boolean };

const validDate = isIsoDate;
function dateRange(start: string, end: string) {
  if (!validDate(start) || !validDate(end) || end < start) throw new Error('Choose valid membership start and expiry dates.');
}
function positiveInteger(n: number, label: string, allowZero = false) {
  if (!Number.isSafeInteger(n) || n < (allowZero ? 0 : 1)) throw new Error(`${label} must be a whole number of paise.`);
}

function planValues(input:PlanInput){
  const name = input.name?.trim();
  if (!name||name.length>100) throw new Error('Enter a plan name of up to 100 characters.');
  const unit=input.durationUnit??'days',value=input.durationValue??input.durationDays??30;
  membershipExpiry('2026-01-01',unit,value);
  positiveInteger(input.feePaise, 'Plan price', true);
  const joining=input.joiningFeePaise??0;positiveInteger(joining,'Joining fee',true);
  if(!Number.isSafeInteger(input.feePaise+joining))throw new Error('Combined plan price is too large.');
  const days=unit==='days'?value:unit==='months'?value*30:value*365;
  return {name,unit,value,joining,days,description:input.description?.trim()??''};
}
export function createPlan(db: GymDatabase, input: PlanInput) {
  const p=planValues(input);
  return db.transaction(()=>{
  const result = db.prepare('INSERT INTO plans(name,duration_days,fee_paise,description,duration_unit,duration_value,joining_fee_paise) VALUES(?,?,?,?,?,?,?)')
    .run(p.name,p.days,input.feePaise,p.description,p.unit,p.value,p.joining);
  const id = Number(result.lastInsertRowid);
  db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,after_json) VALUES('Owner','create','plan',?,?)")
    .run(String(id), JSON.stringify(input));
  return db.prepare('SELECT * FROM plans WHERE id=?').get(id);
  })();
}

export function listPlans(db: GymDatabase) {
  return db.prepare('SELECT * FROM plans ORDER BY archived_at IS NOT NULL,active DESC,duration_days,name').all();
}

export function updatePlan(db: GymDatabase, id: number, input: PlanInput) {
  const current = db.prepare('SELECT * FROM plans WHERE id=? AND archived_at IS NULL').get(id) as Record<string, unknown> | undefined;
  if (!current) throw new Error('Membership plan not found.');
  const next=planValues(input);
  return db.transaction(()=>{
  db.prepare('UPDATE plans SET name=?,duration_days=?,fee_paise=?,description=?,duration_unit=?,duration_value=?,joining_fee_paise=? WHERE id=?').run(next.name,next.days,input.feePaise,next.description,next.unit,next.value,next.joining,id);
  db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,before_json,after_json) VALUES('Owner','update','plan',?,?,?)")
    .run(String(id),JSON.stringify(current),JSON.stringify({...next,feePaise:input.feePaise}));
  return db.prepare('SELECT * FROM plans WHERE id=?').get(id);
  })();
}

export function setPlanStatus(db:GymDatabase,id:number,status:'active'|'inactive'|'archived'){
  if(!['active','inactive','archived'].includes(status))throw new Error('Choose a valid plan status.');
  return db.transaction(()=>{const before=db.prepare('SELECT * FROM plans WHERE id=?').get(id);if(!before)throw new Error('Plan not found.');
    db.prepare('UPDATE plans SET active=?,archived_at=? WHERE id=?').run(status==='active'?1:0,status==='archived'?new Date().toISOString():null,id);
    db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,before_json,after_json) VALUES('Owner','change_status','plan',?,?,?)").run(String(id),JSON.stringify(before),JSON.stringify({status}));
  })();
}

export function createSubscription(db: GymDatabase, input: SubscriptionInput) {
  const requestKey=String(input.requestKey??'');
  if(requestKey&&!/^[A-Za-z0-9-]{10,100}$/.test(requestKey))throw new Error('Reopen the subscription form to identify this request.');
  const requestHash=createHash('sha256').update(JSON.stringify(input,Object.keys(input).sort())).digest('hex');
  if(requestKey){const prior=db.prepare('SELECT id,request_hash FROM memberships WHERE request_key=?').get(requestKey) as {id:number;request_hash:string}|undefined;if(prior){if(prior.request_hash!==requestHash)throw new Error('This subscription request already used different details. Review history and reopen the form.');const charge=db.prepare('SELECT c.id,c.amount_paise-COALESCE((SELECT SUM(amount_paise) FROM invoice_settlements WHERE charge_id=c.id AND reversed_at IS NULL),0) AS balance FROM charges c WHERE c.membership_id=?').get(prior.id) as {id:number;balance:number};return {membershipId:prior.id,chargeId:charge.id,balancePaise:charge.balance};}}
  dateRange(input.startDate, input.expiryDate);
  if (!validDate(input.billingDueDate)) throw new Error('Choose a valid billing due date.');
  const member = db.prepare('SELECT id FROM members WHERE id=? AND archived_at IS NULL').get(input.memberId);
  if (!member) throw new Error('Active member not found.');
  if(db.prepare('SELECT 1 FROM membership_freezes f JOIN memberships s ON s.id=f.membership_id WHERE s.member_id=? AND f.resumed_on IS NULL').get(input.memberId))throw new Error('Resume the approved freeze before assigning or renewing an agreement.');
  const plan = input.planId ? db.prepare('SELECT * FROM plans WHERE id=? AND archived_at IS NULL AND active=1').get(input.planId) as CatalogPlan | undefined : undefined;
  if (input.planId && !plan) throw new Error('Membership plan not found.');
  if(plan&&(input.catalogDurationUnit!==undefined&&input.catalogDurationUnit!==plan.duration_unit||input.catalogDurationValue!==undefined&&input.catalogDurationValue!==plan.duration_value))throw new Error('This plan duration has changed. Reopen the form to review its current dates.');
  if(input.dateOverrideReason&&input.dateOverrideReason.length>500)throw new Error('Expiry adjustment reason must be at most 500 characters.');
  if(plan&&input.catalogDurationUnit!==undefined&&input.expiryDate!==membershipExpiry(input.startDate,plan.duration_unit,plan.duration_value)&&!input.dateOverrideReason?.trim())throw new Error('Explain the manual expiry adjustment before confirming.');
  const planName = plan?.name ?? input.planName?.trim();
  const baseFee = input.feePaise ?? plan?.fee_paise;
  if (!planName || baseFee === undefined) throw new Error('Select a plan or provide a custom plan name and fee.');
  positiveInteger(baseFee, 'Membership fee', true);
  if(plan&&baseFee!==plan.fee_paise)throw new Error('This plan price has changed. Reopen the form to review the current price, or choose a custom plan.');
  const previousMembership=!!db.prepare('SELECT 1 FROM memberships WHERE member_id=?').get(input.memberId);
  const joining=plan&& (input.includeJoiningFee??!previousMembership)?plan.joining_fee_paise:0;
  const fee=baseFee+joining;positiveInteger(fee,'Total price',true);
  const discount = input.discountPaise ?? 0;
  positiveInteger(discount, 'Discount', true);
  if (discount > fee) throw new Error('Discount cannot exceed the membership fee.');
  const run = db.transaction(() => {
    const offers=quoteOffers(db,input.memberId,plan?.id,fee,input.offerIds??[],input.eligibilityConfirmed===true,discount);
    const discountTotal=offers.total,net=fee-discountTotal;
    if(input.expectedPayablePaise!==undefined&&input.expectedPayablePaise!==net)throw new Error('The payable amount changed. Reopen the form and review current prices and offers before confirming.');
    const discountDetails=[...offers.details,...(discount?[{name:'Owner-approved custom discount',amountPaise:discount,reason:input.discountReason?.trim()||'Owner entered at subscription creation'}]:[])];
    const previous = db.prepare("SELECT id,state FROM memberships WHERE member_id=? AND state='active'").all(input.memberId);
    // A future renewal must not end today's valid membership early. Dates still determine expiry.
    const today=businessDate(readSettings(db).timezone);
    if(input.startDate<=today)db.prepare("UPDATE memberships SET state='completed' WHERE member_id=? AND state='active' AND start_date<=?").run(input.memberId,today);
    const sub = db.prepare(`INSERT INTO memberships(member_id,plan_id,plan_name,start_date,expiry_date,billing_due_date,fee_paise,discount_paise,state,joining_fee_paise,discount_details_json,request_key,request_hash)
      VALUES(?,?,?,?,?,?,?,?, 'active',?,?,?,?)`).run(input.memberId, plan?.id ?? null, planName, input.startDate, input.expiryDate, input.billingDueDate, fee, discountTotal,joining,JSON.stringify(discountDetails),requestKey,requestHash);
    const membershipId = Number(sub.lastInsertRowid);snapshotTerms(db,membershipId);
    for(const offer of offers.details)db.prepare('INSERT INTO membership_offers(membership_id,offer_id,snapshot_json) VALUES(?,?,?)').run(membershipId,offer.id,JSON.stringify(offer));
    const charge = db.prepare('INSERT INTO charges(member_id,membership_id,description,amount_paise,due_date) VALUES(?,?,?,?,?)')
      .run(input.memberId, membershipId, `${planName} membership`, net, input.billingDueDate);
    const chargeId = Number(charge.lastInsertRowid);
    db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,before_json,after_json) VALUES('Owner','create','membership',?,?,?)")
      .run(String(membershipId), JSON.stringify(previous), JSON.stringify({ ...input, planName, feePaise: fee,joiningFeePaise:joining,discountPaise:discountTotal,discountDetails,chargeId }));
    return { membershipId, chargeId, balancePaise: net };
  });
  return run();
}

export function renewSubscription(db: GymDatabase, memberId: number, planId: number, dueDate?: string, options:Partial<Pick<SubscriptionInput,'requestKey'|'discountPaise'|'offerIds'|'eligibilityConfirmed'|'includeJoiningFee'|'discountReason'|'expectedPayablePaise'>>={}) {
  const key=options.requestKey??'';
  const fingerprint=createHash('sha256').update(JSON.stringify({operation:'renew',memberId,planId,dueDate:dueDate??null,requestKey:key,discountPaise:options.discountPaise??0,offerIds:options.offerIds??[],eligibilityConfirmed:options.eligibilityConfirmed??false,includeJoiningFee:options.includeJoiningFee??false,discountReason:options.discountReason??'',expectedPayablePaise:options.expectedPayablePaise??null})).digest('hex');
  if(key){const prior=db.prepare('SELECT id,request_hash FROM memberships WHERE request_key=?').get(key) as {id:number;request_hash:string}|undefined;if(prior){if(prior.request_hash!==fingerprint)throw new Error('This renewal request already used different details. Review history and reopen the form.');const charge=db.prepare('SELECT c.id,c.amount_paise-COALESCE((SELECT SUM(amount_paise) FROM invoice_settlements WHERE charge_id=c.id AND reversed_at IS NULL),0) AS balance FROM charges c WHERE c.membership_id=?').get(prior.id) as {id:number;balance:number};return {membershipId:prior.id,chargeId:charge.id,balancePaise:charge.balance};}}
  const plan = db.prepare('SELECT * FROM plans WHERE id=? AND archived_at IS NULL AND active=1').get(planId) as CatalogPlan | undefined;
  if (!plan) throw new Error('Membership plan not found.');
  const settings=readSettings(db),today=businessDate(settings.timezone);
  const history=db.prepare('SELECT * FROM memberships WHERE member_id=?').all(memberId) as Period[];
  const startDate=renewalStart(history,today),expiryDate=membershipExpiry(startDate,plan.duration_unit,plan.duration_value);
  const billingDueDate=dueDate??addDays(startDate,Number(settings.due_offset_days));
  return db.transaction(()=>{const result=createSubscription(db,{...options,memberId,planId,startDate,expiryDate,billingDueDate,includeJoiningFee:options.includeJoiningFee??false});if(key)db.prepare('UPDATE memberships SET request_hash=? WHERE id=?').run(fingerprint,result.membershipId);return result;})();
}

function addDays(date: string, days: number) {
  const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
}

export function listSubscriptions(db: GymDatabase, memberId: number) {
  return db.prepare(`SELECT s.*, c.id AS charge_id, c.amount_paise AS charged_paise,
      COALESCE((SELECT SUM(p.amount_paise) FROM invoice_settlements p WHERE p.charge_id=c.id AND p.reversed_at IS NULL),0) AS paid_paise,
      c.amount_paise-COALESCE((SELECT SUM(p.amount_paise) FROM invoice_settlements p WHERE p.charge_id=c.id AND p.reversed_at IS NULL),0) AS balance_paise
    FROM memberships s LEFT JOIN charges c ON c.membership_id=s.id WHERE s.member_id=? ORDER BY s.id DESC`).all(memberId);
}

export function listAllSubscriptions(db:GymDatabase){
  return db.prepare(`SELECT s.*,m.full_name,m.member_code,m.archived_at,c.id AS charge_id,c.amount_paise AS charged_paise,
    COALESCE((SELECT SUM(p.amount_paise) FROM invoice_settlements p WHERE p.charge_id=c.id AND p.reversed_at IS NULL),0) AS paid_paise,
    c.amount_paise-COALESCE((SELECT SUM(p.amount_paise) FROM invoice_settlements p WHERE p.charge_id=c.id AND p.reversed_at IS NULL),0) AS balance_paise
    FROM memberships s JOIN members m ON m.id=s.member_id LEFT JOIN charges c ON c.membership_id=s.id
    ORDER BY s.id DESC`).all();
}

export function listMemberCharges(db: GymDatabase, memberId: number) {
  return db.prepare(`SELECT c.*, COALESCE(SUM(CASE WHEN p.reversed_at IS NULL THEN p.amount_paise ELSE 0 END),0) AS paid_paise,
      c.amount_paise-COALESCE(SUM(CASE WHEN p.reversed_at IS NULL THEN p.amount_paise ELSE 0 END),0) AS balance_paise,
      m.full_name,m.member_code FROM charges c JOIN members m ON m.id=c.member_id
      LEFT JOIN invoice_settlements p ON p.charge_id=c.id WHERE c.member_id=? GROUP BY c.id ORDER BY c.due_date,c.id`).all(memberId);
}

export function recordPayment(db: GymDatabase, input: PaymentInput) {
  positiveInteger(input.amountPaise, 'Payment');
  if(input.advance!==undefined&&typeof input.advance!=='boolean')throw new Error('Choose an invoice receipt or an unallocated advance.');
  if(input.chargeId!==undefined&&(!Number.isSafeInteger(input.chargeId)||input.chargeId<1)||input.advance&&input.chargeId!==undefined)throw new Error('Select one valid invoice, or record an advance separately.');
  if (!['cash','upi','bank_transfer','card','other'].includes(input.method)) throw new Error('Choose a supported payment method.');
  const member = db.prepare('SELECT id FROM members WHERE id=? AND archived_at IS NULL').get(input.memberId);
  if (!member) throw new Error('Active member not found.');
  const requestKey=String(input.requestKey??'');if(requestKey&&!/^[A-Za-z0-9-]{10,100}$/.test(requestKey))throw new Error('The payment request could not be identified. Reopen the payment form.');
  if(requestKey){const prior=db.prepare('SELECT * FROM payments WHERE request_key=?').get(requestKey) as {id:number;member_id:number;charge_id:number;amount_paise:number;method:string;payment_date:string;transaction_ref:string;note:string;reversed_at:string|null}|undefined;if(prior){if((input.advance===true)!==(prior.charge_id===null)||prior.member_id!==input.memberId||prior.amount_paise!==input.amountPaise||prior.method!==input.method||input.chargeId&&prior.charge_id!==input.chargeId||input.paymentDate&&prior.payment_date!==input.paymentDate||prior.transaction_ref!==(input.transactionRef?.trim()??'')||prior.note!==(input.note?.trim()??''))throw new Error('This payment request was already used with different details. Review the history and reopen the form.');if(prior.reversed_at)throw new Error('This payment was already recorded and later corrected. Review payment history.');const balance=prior.charge_id===null?advanceBalance(db,prior.id):(db.prepare('SELECT c.amount_paise-COALESCE((SELECT SUM(p.amount_paise) FROM invoice_settlements p WHERE p.charge_id=c.id AND p.reversed_at IS NULL),0) AS balance FROM charges c WHERE c.id=?').get(prior.charge_id) as {balance:number}).balance;return {paymentId:prior.id,chargeId:prior.charge_id,balancePaise:balance};}}
  if(!readSettings(db).payment_methods.split(',').includes(input.method))throw new Error('This payment method is disabled. Choose an enabled method or update Settings.');
  const ref = input.transactionRef?.trim() ?? '';
  if (ref && db.prepare('SELECT id FROM payments WHERE method=? AND transaction_ref=? AND reversed_at IS NULL').get(input.method, ref)) throw new Error('This transaction reference has already been recorded.');
  const run = db.transaction(() => {
    const charge = input.advance ? undefined : input.chargeId
      ? db.prepare('SELECT id,member_id,amount_paise FROM charges WHERE id=? AND member_id=?').get(input.chargeId, input.memberId) as { id:number; member_id:number; amount_paise:number } | undefined
      : db.prepare(`SELECT c.id,c.member_id,c.amount_paise FROM charges c WHERE c.member_id=? AND
          c.amount_paise-COALESCE((SELECT SUM(p.amount_paise) FROM invoice_settlements p WHERE p.charge_id=c.id AND p.reversed_at IS NULL),0)>0
          ORDER BY c.due_date,c.id LIMIT 1`).get(input.memberId) as { id:number; member_id:number; amount_paise:number } | undefined;
    if (!charge&&!input.advance) throw new Error('No outstanding charge is available for this member.');
    const paid = (db.prepare('SELECT COALESCE(SUM(amount_paise),0) AS total FROM invoice_settlements WHERE charge_id=? AND reversed_at IS NULL').get(charge?.id??-1) as { total:number }).total;
    const remaining = charge ? charge.amount_paise-paid : 0;
    if (!input.advance&&input.amountPaise > remaining) throw new Error(`Payment exceeds the remaining balance of ${formatBusinessMoney(remaining,readSettings(db).currency)}.`);
    const paymentDate = input.paymentDate ?? businessDate(readSettings(db).timezone);
    if (!validDate(paymentDate)||paymentDate>businessDate(readSettings(db).timezone)) throw new Error('Choose a valid payment date.');
    const result = db.prepare(`INSERT INTO payments(member_id,charge_id,amount_paise,method,transaction_ref,note,payment_date,request_key)
      VALUES(?,?,?,?,?,?,?,?)`).run(input.memberId, charge?.id??null, input.amountPaise, input.method, ref, input.note?.trim() ?? '', paymentDate,requestKey);
    const paymentId = Number(result.lastInsertRowid);
    db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,after_json) VALUES('Owner','record','payment',?,?)")
      .run(String(paymentId), JSON.stringify({ ...input, transactionRef: ref, chargeId: charge?.id??null }));
    return { paymentId, chargeId: charge?.id??null, balancePaise: input.advance?input.amountPaise:remaining - input.amountPaise };
  });
  return run();
}

export function reversePayment(db: GymDatabase, paymentId: number, reason: string) {
  if (!reason?.trim()) throw new Error('Enter a reason for the payment correction.');
  const current = db.prepare('SELECT * FROM payments WHERE id=? AND reversed_at IS NULL').get(paymentId) as Record<string, unknown> | undefined;
  if (!current) throw new Error('Active payment record not found.');
  if(db.prepare('SELECT 1 FROM refunds WHERE payment_id=? AND reversed_at IS NULL').get(paymentId))throw new Error('This payment has refunds; retain it and correct through an audited new transaction.');
  if(db.prepare('SELECT 1 FROM credit_allocations WHERE advance_id=? AND reversed_at IS NULL').get(paymentId))throw new Error('Reverse active credit allocations before correcting the advance.');
  const run = db.transaction(() => {
    db.prepare('UPDATE payments SET reversed_at=CURRENT_TIMESTAMP,reversal_reason=? WHERE id=?').run(reason.trim(), paymentId);
    db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,before_json,after_json) VALUES('Owner','reverse','payment',?,?,?)")
      .run(String(paymentId), JSON.stringify(current), JSON.stringify({ ...current, reversed_at: new Date().toISOString(), reversal_reason: reason.trim() }));
  });
  run();
}

export function setSubscriptionState(db: GymDatabase, subscriptionId: number, state: 'active'|'paused'|'cancelled') {
  const current=db.prepare('SELECT * FROM memberships WHERE id=?').get(subscriptionId) as Record<string,unknown>|undefined;
  if(!current) throw new Error('Membership history entry not found.');
  if(!['active','paused','cancelled'].includes(state))throw new Error('Choose a valid membership state.');
  const member=db.prepare('SELECT archived_at FROM members WHERE id=?').get(current.member_id) as {archived_at:string|null};
  if(member.archived_at)throw new Error('Restore the archived member before changing membership access.');
  const periods=db.prepare('SELECT * FROM memberships WHERE member_id=?').all(current.member_id) as Period[];
  if(current.state==='cancelled'||current.state==='completed'&&periodStatus(current as unknown as Period,businessDate(readSettings(db).timezone),periods)!=='Active')throw new Error('This agreement is closed. Create a new membership instead of reopening its history.');
  if(state==='active'&&resumeFreeze(db,subscriptionId))return;
  if(db.prepare('SELECT 1 FROM membership_freezes WHERE membership_id=? AND resumed_on IS NULL').get(subscriptionId))throw new Error('Resume the approved freeze before cancelling or changing this agreement.');
  db.transaction(()=>{
  db.prepare('UPDATE memberships SET state=? WHERE id=?').run(state,subscriptionId);
  db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,before_json,after_json) VALUES('Owner','change_state','membership',?,?,?)")
    .run(String(subscriptionId),JSON.stringify(current),JSON.stringify({...current,state}));
  })();
}

export function listPayments(db: GymDatabase) {
  return db.prepare(`SELECT p.*,m.full_name,m.member_code,m.phone,COALESCE(c.description,'Unallocated advance') AS description,c.due_date FROM payments p
    JOIN members m ON m.id=p.member_id LEFT JOIN charges c ON c.id=p.charge_id ORDER BY p.id DESC`).all();
}

export function listOpenCharges(db: GymDatabase) {
  return db.prepare(`SELECT c.id AS charge_id,c.member_id,c.description,c.due_date,c.amount_paise,
    c.amount_paise-COALESCE(SUM(CASE WHEN p.reversed_at IS NULL THEN p.amount_paise ELSE 0 END),0) AS balance_paise,
    m.full_name,m.member_code,m.phone,m.archived_at,m.whatsapp_consent,COALESCE(s.plan_name,c.description) AS plan_name FROM charges c JOIN members m ON m.id=c.member_id LEFT JOIN invoice_settlements p ON p.charge_id=c.id LEFT JOIN memberships s ON s.id=c.membership_id
    GROUP BY c.id HAVING balance_paise>0 ORDER BY c.due_date,c.id`).all();
}

export function listAttendance(db: GymDatabase, date?: string,month?:string) {
  if(month){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new Error('Choose a valid attendance month.');return db.prepare('SELECT a.*,m.full_name,m.member_code,m.phone FROM attendance a JOIN members m ON m.id=a.member_id WHERE substr(a.visit_date,1,7)=? ORDER BY a.visit_date DESC,a.id DESC').all(month);}
  if(date&&!isIsoDate(date))throw new Error('Choose a valid attendance date.');
  return date
    ? db.prepare('SELECT a.*,m.full_name,m.member_code,m.phone FROM attendance a JOIN members m ON m.id=a.member_id WHERE a.visit_date=? ORDER BY a.checkin_at DESC').all(date)
    : db.prepare('SELECT a.*,m.full_name,m.member_code,m.phone FROM attendance a JOIN members m ON m.id=a.member_id ORDER BY a.id DESC LIMIT 500').all();
}

export function recordCheckin(db: GymDatabase, memberId: number, visitDate?: string) {
  const date=visitDate??businessDate(readSettings(db).timezone);
  if(!validDate(date)) throw new Error('Choose a valid attendance date.');
  if(date>businessDate(readSettings(db).timezone))throw new Error('Attendance cannot be recorded for a future date.');
  if(!db.prepare('SELECT 1 FROM members WHERE id=? AND archived_at IS NULL').get(memberId)) throw new Error('Active member not found.');
  attendanceAllowed(db,memberId,date);
  const now=new Date().toISOString();
  const run=db.transaction(()=>{
    const result=db.prepare('INSERT INTO attendance(member_id,checkin_at,visit_date) VALUES(?,?,?)').run(memberId,now,date);
    const id=Number(result.lastInsertRowid);
    db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,after_json) VALUES('Owner','check_in','attendance',?,?)").run(String(id),JSON.stringify({memberId,visitDate:date,checkinAt:now}));
    return db.prepare('SELECT * FROM attendance WHERE id=?').get(id);
  });
  try{return run();}catch(error){if(String(error).includes('UNIQUE constraint failed'))throw new Error('This member is already checked in for that date.');throw error;}
}

export function dashboardNumbers(db: GymDatabase) {
  const today = businessDate(readSettings(db).timezone);
  const month = today.slice(0, 7);
  const cutoff = addDays(today, -14);
  const scalar = (sql: string, ...params: unknown[]) => (db.prepare(sql).get(...params) as { value: number }).value;
  const totalMembers = scalar('SELECT COUNT(*) AS value FROM members WHERE archived_at IS NULL');
  const newMembersMonth = scalar("SELECT COUNT(*) AS value FROM members WHERE archived_at IS NULL AND substr(joined_date,1,7)=?",month);
  const register=listMembers(db);
  const activeMembers=register.filter(m=>m.membership_status==='Active').length;
  const expiredMembers=register.filter(m=>m.membership_status==='Expired').length;
  const inactiveMembers=register.filter(m=>m.membership_status==='Active'&&m.joined_date<=cutoff&&(!m.last_visit_date||m.last_visit_date<cutoff)).length;
  const archivedMembers=scalar('SELECT COUNT(*) AS value FROM members WHERE archived_at IS NOT NULL');
  const allRegisteredMembers=totalMembers+archivedMembers;
  const attendanceToday=scalar('SELECT COUNT(*) AS value FROM attendance WHERE visit_date=?',today);
  const collectedToday = scalar("SELECT COALESCE(SUM(amount_paise),0) AS value FROM payments WHERE reversed_at IS NULL AND payment_date=?", today)-scalar('SELECT COALESCE(SUM(amount_paise),0) AS value FROM refunds WHERE reversed_at IS NULL AND refund_date=?',today);
  const collectedMonth = scalar("SELECT COALESCE(SUM(amount_paise),0) AS value FROM payments WHERE reversed_at IS NULL AND substr(payment_date,1,7)=?", month)-scalar('SELECT COALESCE(SUM(amount_paise),0) AS value FROM refunds WHERE reversed_at IS NULL AND substr(refund_date,1,7)=?',month);
  const outstanding = scalar(`SELECT COALESCE(SUM(c.amount_paise-COALESCE((SELECT SUM(p.amount_paise) FROM invoice_settlements p WHERE p.charge_id=c.id AND p.reversed_at IS NULL),0)),0) AS value FROM charges c`);
  const overdueMembers = scalar(`SELECT COUNT(DISTINCT c.member_id) AS value FROM charges c WHERE c.due_date<? AND
    c.amount_paise-COALESCE((SELECT SUM(p.amount_paise) FROM invoice_settlements p WHERE p.charge_id=c.id AND p.reversed_at IS NULL),0)>0`, today);
  const expiringSoon=register.filter(m=>expiresWithinWeek(m,today)).length;
  const dueToday = scalar(`SELECT COUNT(DISTINCT member_id) AS value FROM charges c WHERE due_date=? AND
    c.amount_paise-COALESCE((SELECT SUM(p.amount_paise) FROM invoice_settlements p WHERE p.charge_id=c.id AND p.reversed_at IS NULL),0)>0`, today);
  const dueRows = db.prepare(`SELECT m.id,m.member_code,m.full_name,m.phone,s.plan_name,c.id AS charge_id,c.due_date,
    c.amount_paise-COALESCE(SUM(CASE WHEN p.reversed_at IS NULL THEN p.amount_paise ELSE 0 END),0) AS balance_paise,
    MAX(p.payment_date) AS last_payment_date,m.whatsapp_consent,m.archived_at
    FROM charges c JOIN members m ON m.id=c.member_id LEFT JOIN invoice_settlements p ON p.charge_id=c.id
    LEFT JOIN memberships s ON s.id=c.membership_id
    GROUP BY c.id HAVING balance_paise>0 ORDER BY c.due_date,c.id LIMIT 10`).all();
  const recentPayments = db.prepare(`SELECT p.id,p.payment_date,p.amount_paise,p.method,m.full_name,m.member_code,c.description
    FROM payments p JOIN members m ON m.id=p.member_id LEFT JOIN charges c ON c.id=p.charge_id
    WHERE p.reversed_at IS NULL ORDER BY p.id DESC LIMIT 6`).all();
  const recentCheckins = db.prepare(`SELECT a.checkin_at,a.visit_date,m.full_name,m.member_code FROM attendance a JOIN members m ON m.id=a.member_id
    ORDER BY a.id DESC LIMIT 6`).all();
  return { today, totalMembers, allRegisteredMembers, archivedMembers, newMembersMonth, activeMembers, expiredMembers, attendanceToday, inactiveMembers, collectedToday, collectedMonth,
    outstanding, overdueMembers, expiringSoon, dueToday, dueRows, recentPayments, recentCheckins };
}
