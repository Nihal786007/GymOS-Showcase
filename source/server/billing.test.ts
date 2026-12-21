import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlan, createSubscription, listMemberCharges, listSubscriptions, recordCheckin, recordPayment, renewSubscription, reversePayment } from './billing.ts';
import { openDatabase } from './db.ts';
import { createMember } from './members.ts';

function setup() {
  const db = openDatabase(':memory:');
  const member = createMember(db, { fullName: 'Rahul Sharma', phone: '+91 98765 43210', joinedDate: '2026-10-01' }) as { id:number };
  const plan = createPlan(db, { name: 'Monthly', durationDays: 30, feePaise: 150000 }) as { id:number };
  return { db, member, plan };
}

test('₹1,500 charge accepts ₹800 then ₹700 and preserves each receipt', () => {
  const { db, member, plan } = setup();
  const { chargeId } = createSubscription(db, { memberId:member.id,planId:plan.id,startDate:'2026-10-01',expiryDate:'2026-10-31',billingDueDate:'2026-10-25' });
  const first = recordPayment(db,{memberId:member.id,chargeId,amountPaise:80000,method:'upi',transactionRef:'UPI-1',paymentDate:'2026-10-10'});
  assert.equal(first.balancePaise,70000);
  const second = recordPayment(db,{memberId:member.id,chargeId,amountPaise:70000,method:'cash',paymentDate:'2026-10-25'});
  assert.equal(second.balancePaise,0);
  const charge = (listMemberCharges(db,member.id) as Array<{balance_paise:number;paid_paise:number}>)[0]!;
  assert.equal(charge.paid_paise,150000);
  assert.equal(charge.balance_paise,0);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM payments').get() as {n:number}).n,2);
  db.close();
});

test('payment references cannot be double-recorded and overpayment is rejected', () => {
  const { db, member, plan } = setup();
  const { chargeId } = createSubscription(db,{memberId:member.id,planId:plan.id,startDate:'2026-10-01',expiryDate:'2026-10-31',billingDueDate:'2026-10-30'});
  recordPayment(db,{memberId:member.id,chargeId,amountPaise:80000,method:'upi',transactionRef:'same-ref'});
  assert.throws(()=>recordPayment(db,{memberId:member.id,chargeId,amountPaise:1000,method:'upi',transactionRef:'same-ref'}),/already been recorded/);
  assert.throws(()=>recordPayment(db,{memberId:member.id,chargeId,amountPaise:80000,method:'cash'}),/exceeds the remaining balance/);
  db.close();
});

test('renewal appends a new membership and keeps billing date separate from expiry', () => {
  const { db, member, plan } = setup();
  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
  const later = new Date(today+'T12:00:00Z'); later.setUTCDate(later.getUTCDate()+5);
  const start = later.toISOString().slice(0,10);
  const end = new Date(later); end.setUTCDate(end.getUTCDate()+29);
  const expiry = end.toISOString().slice(0,10);
  createSubscription(db,{memberId:member.id,planId:plan.id,startDate:start,expiryDate:expiry,billingDueDate:start});
  const renewed = renewSubscription(db,member.id,plan.id,'2027-01-20');
  const history = listSubscriptions(db,member.id) as Array<{start_date:string;expiry_date:string;billing_due_date:string;state:string}>;
  assert.equal(history.length,2);
  assert.equal(history[0]?.start_date,new Date(new Date(expiry+'T12:00:00Z').getTime()+86400000).toISOString().slice(0,10));
  assert.equal(history[0]?.billing_due_date,'2027-01-20');
  assert.notEqual(history[0]?.billing_due_date,history[0]?.expiry_date);
  assert.equal(history[1]?.state,'active'); // Its future validity period has not ended early.
  assert.ok(renewed.chargeId>0);
  db.close();
});

test('reversing a payment restores its charge balance and records reason', () => {
  const { db, member, plan } = setup();
  const { chargeId } = createSubscription(db,{memberId:member.id,planId:plan.id,startDate:'2026-10-01',expiryDate:'2026-10-31',billingDueDate:'2026-10-30'});
  const payment = recordPayment(db,{memberId:member.id,chargeId,amountPaise:50000,method:'cash'});
  reversePayment(db,payment.paymentId,'Entered against the wrong member');
  assert.equal((listMemberCharges(db,member.id) as Array<{balance_paise:number}>)[0]?.balance_paise,150000);
  assert.equal((db.prepare('SELECT reversal_reason FROM payments WHERE id=?').get(payment.paymentId) as {reversal_reason:string}).reversal_reason,'Entered against the wrong member');
  db.close();
});

test('attendance check-in is independent of payment and duplicate visits are blocked', () => {
  const { db, member } = setup();
  recordCheckin(db,member.id,'2026-10-25');
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM attendance WHERE member_id=?').get(member.id) as {n:number}).n,1);
  assert.throws(()=>recordCheckin(db,member.id,'2026-10-25'),/already checked in/);
  db.close();
});

test('₹1500 minus ₹500 minus ₹1000 clears overdue balance and keeps two receipts', async()=>{
 const {dashboardNumbers}=await import('./billing.ts');const {listMembers}=await import('./members.ts');
 const {db,member,plan}=setup();const {chargeId}=createSubscription(db,{memberId:member.id,planId:plan.id,startDate:'2026-10-01',expiryDate:'2026-10-31',billingDueDate:'2026-10-01'});
 assert.equal(recordPayment(db,{memberId:member.id,chargeId,amountPaise:50000,method:'cash'}).balancePaise,100000);
 assert.equal((listMembers(db) as Array<{oldest_open_due_date:string}>)[0]?.oldest_open_due_date,'2026-10-01');
 assert.equal((dashboardNumbers(db) as {overdueMembers:number}).overdueMembers,1);
 assert.equal(recordPayment(db,{memberId:member.id,chargeId,amountPaise:100000,method:'upi'}).balancePaise,0);
 assert.equal((dashboardNumbers(db) as {overdueMembers:number}).overdueMembers,0);
 assert.equal((listMembers(db) as Array<{oldest_open_due_date:string|null}>)[0]?.oldest_open_due_date,null);
 assert.equal((db.prepare('SELECT COUNT(*) AS count FROM payments').get() as {count:number}).count,2);db.close();
});

test('early renewals preserve today’s validity, including history from older releases',async()=>{
 const {dashboardNumbers}=await import('./billing.ts');const {setArchived}=await import('./members.ts');
 const {db,member,plan}=setup();const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());const end=new Date(today+'T12:00:00Z');end.setUTCDate(end.getUTCDate()+5);const expiry=end.toISOString().slice(0,10);
 const first=createSubscription(db,{memberId:member.id,planId:plan.id,startDate:today,expiryDate:expiry,billingDueDate:today});renewSubscription(db,member.id,plan.id);
 let dashboard=dashboardNumbers(db);assert.equal(dashboard.activeMembers,1);assert.equal(dashboard.expiredMembers,0);assert.equal(dashboard.expiringSoon,1);
 assert.equal((listSubscriptions(db,member.id) as Array<{state:string}>)[1]?.state,'active');
 db.prepare("UPDATE memberships SET state='completed' WHERE id=?").run(first.membershipId);dashboard=dashboardNumbers(db);assert.equal(dashboard.activeMembers,1);assert.equal(dashboard.expiredMembers,0);
 setArchived(db,member.id,true);dashboard=dashboardNumbers(db);assert.equal(dashboard.activeMembers,0);assert.equal(dashboard.expiringSoon,0);db.close();
});
