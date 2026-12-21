import {addDateDays,membershipExpiry,type DurationUnit,type Offer} from './membership.ts';
export function calculatedExpiry(start:string,unit:DurationUnit,value:number){try{return membershipExpiry(start,unit,value);}catch{return '';}}
export function calculatedDue(start:string,offset:number){try{return addDateDays(start,offset);}catch{return '';}}
export function availableOffers(offers:Offer[],today:string,planId:number|undefined,renewal:boolean){return offers.filter(o=>o.active&&today>=o.starts_on&&today<=o.ends_on&&(!o.eligible_plan_ids.length||planId!==undefined&&o.eligible_plan_ids.includes(planId))&&(o.usage_limit===null||o.used<o.usage_limit)&&(o.category!=='renewal'||renewal)&&(o.category!=='new_member'||!renewal));}
export function selectedPaymentCharge<T extends {charge_id:number;member_id:number}>(charges:T[],chargeId?:number,memberId?:number){return charges.find(c=>c.charge_id===chargeId)??charges.find(c=>c.member_id===memberId)??charges[0];}
