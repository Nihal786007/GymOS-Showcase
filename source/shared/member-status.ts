import {addDateDays} from './membership.ts';
export type Period={id:number;start_date:string;expiry_date:string;state:string;plan_name:string;billing_due_date:string};
export type MembershipStatus='Active'|'Scheduled'|'Expired'|'Paused'|'Cancelled'|'Completed'|'No membership';
export function periodStatus(period:Period|undefined,today:string,all:Period[]=[]):MembershipStatus{
  if(!period)return 'No membership';
  if(period.state==='cancelled')return 'Cancelled';
  if(period.expiry_date<today)return 'Expired';
  if(period.state==='paused')return 'Paused';
  // Older versions completed the current agreement when scheduling a renewal.
  const legacyCurrent=period.state==='completed'&&period.start_date<=today&&all.some(p=>p.state==='active'&&p.start_date>period.expiry_date&&p.start_date>today);
  if(period.state==='completed'&&!legacyCurrent)return 'Completed';
  return period.start_date>today?'Scheduled':'Active';
}
export function memberPeriod(periods:Period[],today:string){
  const newest=(a:Period,b:Period)=>b.start_date.localeCompare(a.start_date)||b.id-a.id;
  const covering=periods.filter(p=>p.start_date<=today&&p.expiry_date>=today).sort(newest);
  const current=covering.find(p=>periodStatus(p,today,periods)==='Active')??covering.find(p=>p.state==='paused')??covering[0];
  return current??periods.filter(p=>p.start_date>today&&['active','paused'].includes(p.state)).sort((a,b)=>a.start_date.localeCompare(b.start_date)||a.id-b.id)[0]??[...periods].sort((a,b)=>b.expiry_date.localeCompare(a.expiry_date)||newest(a,b))[0];
}
export function renewalStart(periods:Period[],today:string){const last=periods.filter(p=>!['cancelled','paused'].includes(p.state)).map(p=>p.expiry_date).sort().at(-1);return last&&last>=today?addDateDays(last,1):today;}
export type MemberSummary={id:number;member_code:string;full_name:string;phone:string;email:string;joined_date:string;notes:string;whatsapp_consent:number;archived_at:string|null;attendance_count:number;last_visit_date:string|null;plan_name?:string;expiry_date?:string;start_date?:string;membership_state?:string;membership_status:MembershipStatus;billing_due_date?:string;oldest_open_due_date:string|null;charge_count:number;total_charged_paise:number;total_paid_paise:number;balance_paise:number;renewal_start_date:string;has_membership:boolean;has_partial_charge:boolean;has_unpaid_charge:boolean;has_overdue_charge:boolean};
export function expiresWithinWeek(member:MemberSummary,today:string){
  return member.membership_status==='Active'&&!!member.expiry_date&&member.expiry_date>=today&&member.expiry_date<=addDateDays(today,7);
}
export function memberMatches(member:MemberSummary,query:string,membership='All statuses',payment='Any payment status',today?:string){
  const q=query.normalize('NFKC').trim().toLocaleLowerCase('en-IN');
  const digits=/^[+()\d\s-]+$/.test(q)?q.replace(/\D/g,''):'';
  const match=!q||[member.full_name,member.member_code,member.email].some(value=>value.toLocaleLowerCase('en-IN').includes(q))||member.phone.includes(q)||!!digits&&member.phone.replace(/\D/g,'').includes(digits);
  const status=membership==='All statuses'||member.membership_status===membership||membership==='Expiring in 7 days'&&!!today&&expiresWithinWeek(member,today);
  const financial=payment==='Any payment status'||payment==='No fees assigned'&&member.charge_count===0||payment==='No payment required'&&member.charge_count>0&&member.total_charged_paise===0||payment==='Paid'&&member.total_paid_paise>0&&member.balance_paise===0||payment==='Unpaid'&&member.has_unpaid_charge||payment==='Partially paid'&&member.has_partial_charge||payment==='Overdue'&&member.has_overdue_charge;
  return match&&status&&financial;
}
