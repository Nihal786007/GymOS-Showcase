import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from './db.ts';
import {createMember} from './members.ts';
import {createSubscription,recordPayment,reversePayment} from './billing.ts';
import {getMemberProfile} from './member-profile.ts';
import {DEFAULT_BUSINESS,businessDate} from '../shared/business.ts';
import {addDateDays} from '../shared/membership.ts';
import {editedReminderUrl,memberReminder} from '../shared/member-reminders.ts';

test('WhatsApp drafts use current dates and recorded receipts; corrected receipts and missing opt-in reject',()=>{
  const db=openDatabase(':memory:');
  try{
    const today=businessDate();
    const settings={...DEFAULT_BUSINESS,gym_name:'Fictional Fitness'};
    const member=createMember(db,{fullName:'Fictional Member',phone:'9000010002',joinedDate:today,whatsappConsent:true}) as {id:number};
    const agreement=createSubscription(db,{memberId:member.id,planName:'Monthly',feePaise:150000,startDate:today,expiryDate:addDateDays(today,7),billingDueDate:today});
    const payment=recordPayment(db,{memberId:member.id,chargeId:agreement.chargeId,amountPaise:50050,method:'cash'});
    const profile=getMemberProfile(db,member.id);
    assert.match(memberReminder(settings,profile,{kind:'renewal'}).text,/Monthly membership ends on/);
    assert.throws(()=>memberReminder(settings,profile,{kind:'expiry'}),/no longer eligible/);
    assert.match(memberReminder(settings,{...profile,member:{...profile.member,membership_status:'Expired'}},{kind:'expiry'}).text,/Monthly membership expired on/);
    const ack=memberReminder(settings,profile,{kind:'payment',paymentId:payment.paymentId});
    assert.match(ack.text,/₹500\.50/);
    assert.match(ack.text,/Fictional Fitness/);
    assert.equal(new URL(editedReminderUrl(ack.phone,'Owner edit + ₹500')).searchParams.get('text'),'Owner edit + ₹500');
    assert.throws(()=>editedReminderUrl(ack.phone,'あ'.repeat(1000)),/too long/);
    assert.throws(()=>memberReminder(settings,{...profile,member:{...profile.member,whatsapp_consent:0}},{kind:'renewal'}),/permission/);
    reversePayment(db,payment.paymentId,'Fictional correction');
    assert.throws(()=>memberReminder(settings,getMemberProfile(db,member.id),{kind:'payment',paymentId:payment.paymentId}),/corrected/);
  }finally{db.close();}
});
