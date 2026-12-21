import {formatBusinessDate,formatBusinessMoney,type BusinessSettings} from './business.ts';
import type {MemberProfile} from './member-profile.ts';
import {expiresWithinWeek} from './member-status.ts';
import {createWhatsAppUrl,tryIndianPhone} from './phone.mjs';

export type MemberReminder = {kind:'renewal'|'expiry'} | {kind:'payment';paymentId:number};
export type ReminderDraft = {text:string;phone:string;name:string};

export function requireReminderRecipient(settings:BusinessSettings, recipient:{phone:string;whatsapp_consent:number;archived_at?:string|null}){
  if(settings.whatsapp_reminders==='disabled')throw new Error('WhatsApp reminders are disabled. Enable them in Settings first.');
  if(recipient.archived_at)throw new Error('Restore this member before preparing a WhatsApp message.');
  if(!recipient.whatsapp_consent)throw new Error('Record the member’s WhatsApp permission before preparing a message.');
  const phone=tryIndianPhone(recipient.phone);
  if(!phone)throw new Error('Correct the member’s saved mobile number before preparing a message.');
  return phone;
}

export function memberReminder(settings:BusinessSettings,profile:MemberProfile,request:MemberReminder):ReminderDraft{
  const {member,payments,today}=profile;
  const phone=requireReminderRecipient(settings,member);
  const greeting=`Hi ${member.full_name},`;
  const signature=`Thank you, ${settings.gym_name}.`;
  let body:string;
  if(request.kind==='payment'){
    const payment=payments.find(item=>item.id===request.paymentId&&!item.reversed_at);
    if(!payment)throw new Error('This payment is unavailable or has been corrected.');
    body=`We recorded your payment of ${formatBusinessMoney(payment.amount_paise,settings.currency)} on ${formatBusinessDate(payment.payment_date)} (receipt #${payment.id}).`;
  }else{
    const expiry=member.expiry_date;
    if(!expiry||!member.plan_name||(request.kind==='renewal'?!expiresWithinWeek(member,today):member.membership_status!=='Expired'))throw new Error('This membership is no longer eligible for that reminder.');
    const date=formatBusinessDate(expiry);
    body=request.kind==='renewal'
      ?`Your ${member.plan_name} membership ends on ${date}. Please contact us if you’d like to renew.`
      :`Your ${member.plan_name} membership expired on ${date}. Please contact us if you’d like to renew.`;
  }
  return {phone,name:member.full_name,text:`${greeting}\n\n${body}\n\n${signature}`};
}

export function editedReminderUrl(phone:string,text:string){
  if(!text.trim())throw new Error('Enter a message before opening WhatsApp.');
  const url=createWhatsAppUrl(phone,text.trim());
  if(url.length>4000)throw new Error('This message is too long for WhatsApp. Shorten it and try again.');
  return url;
}
