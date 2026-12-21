import {isIsoDate} from './business.ts';

export type DurationUnit = 'days'|'months'|'years';
export type CatalogPlan = {id:number;name:string;duration_days:number;duration_unit:DurationUnit;duration_value:number;fee_paise:number;joining_fee_paise:number;description:string;active:number;archived_at:string|null};
export type Offer = {id:number;name:string;category:string;eligibility:string;eligible_plan_ids:number[];kind:'percent'|'fixed';value:number;starts_on:string;ends_on:string;active:number;usage_limit:number|null;combinable:number;used:number};

export function addDateDays(date:string,days:number){
  if(!isIsoDate(date)||!Number.isInteger(days))throw new Error('Choose a valid start date.');
  const result=new Date(date+'T12:00:00Z');result.setUTCDate(result.getUTCDate()+days);return result.toISOString().slice(0,10);
}
// Membership includes its start and expiry dates. Calendar anniversary is clamped
// to the last valid day in its target month; expiry is the day before that boundary.
export function membershipExpiry(start:string,unit:DurationUnit,value:number){
  if(!isIsoDate(start)||!Number.isInteger(value)||value<1||value>({days:3650,months:120,years:10}[unit]??0))throw new Error('Choose a valid membership duration (up to ten years).');
  if(unit==='days')return addDateDays(start,value-1);
  const [year,month,day]=start.split('-').map(Number);
  const target=new Date(Date.UTC(year,month-1+(unit==='years'?value*12:value),1,12));
  const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0,12)).getUTCDate();
  target.setUTCDate(Math.min(day,last));
  return addDateDays(target.toISOString().slice(0,10),-1);
}
export function durationLabel(plan:Pick<CatalogPlan,'duration_unit'|'duration_value'>){return `${plan.duration_value} ${plan.duration_value===1?plan.duration_unit.slice(0,-1):plan.duration_unit}`;}
export function discountAmount(gross:number,offer:Pick<Offer,'kind'|'value'>){
  if(!Number.isSafeInteger(gross)||gross<0||!Number.isSafeInteger(offer.value)||offer.value<1)throw new Error('Invalid discount amount.');
  // Percent values are basis points: 1250 = 12.50%. BigInt rounds half-up to paise.
  const amount=offer.kind==='percent'?Number((BigInt(gross)*BigInt(offer.value)+5000n)/10000n):offer.value;
  if(!Number.isSafeInteger(amount))throw new Error('Discount is too large.');
  return amount;
}
