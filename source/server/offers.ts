import type {GymDatabase} from './db.ts';
import {businessDate,isIsoDate} from '../shared/business.ts';
import {discountAmount,type Offer} from '../shared/membership.ts';
import {readSettings} from './settings.ts';

export type OfferInput={name:string;category:string;eligibility:string;eligiblePlanIds:number[];kind:'percent'|'fixed';value:number;startsOn:string;endsOn:string;active:boolean;usageLimit?:number|null;combinable:boolean};
export function listOffers(db:GymDatabase):Offer[]{
  return (db.prepare('SELECT o.*,(SELECT COUNT(*) FROM membership_offers u WHERE u.offer_id=o.id) AS used FROM offers o ORDER BY o.id DESC').all() as Array<Omit<Offer,'eligible_plan_ids'>&{eligible_plan_ids:string}>).map(o=>({...o,eligible_plan_ids:JSON.parse(o.eligible_plan_ids)}));
}
export function validateOfferBackup(db:GymDatabase){
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='offers'").get())return;
  for(const o of listOffers(db)){
    if(typeof o.name!=='string'||!o.name.trim()||!Array.isArray(o.eligible_plan_ids)||o.eligible_plan_ids.some(id=>!Number.isSafeInteger(id)||!db.prepare('SELECT 1 FROM plans WHERE id=?').get(id))||!['percent','fixed'].includes(o.kind)||!Number.isSafeInteger(o.value)||o.value<1||o.kind==='percent'&&o.value>10000||!isIsoDate(o.starts_on)||!isIsoDate(o.ends_on)||o.ends_on<o.starts_on||![0,1].includes(o.active)||![0,1].includes(o.combinable)||o.usage_limit!==null&&(!Number.isSafeInteger(o.usage_limit)||o.usage_limit<1))throw new Error('This backup contains an invalid offer. No records were replaced.');
  }
  for(const row of db.prepare('SELECT discount_details_json FROM memberships').all() as Array<{discount_details_json:string}>){if(!Array.isArray(JSON.parse(row.discount_details_json)))throw new Error('This backup contains invalid discount history.');}
  for(const row of db.prepare('SELECT snapshot_json FROM membership_offers').all() as Array<{snapshot_json:string}>){const value=JSON.parse(row.snapshot_json);if(!value||typeof value!=='object'||typeof value.name!=='string'||!Number.isSafeInteger(value.amountPaise)||value.amountPaise<0)throw new Error('This backup contains invalid offer history.');}
}
export function saveOffer(db:GymDatabase,input:OfferInput,id?:number){
  const name=String(input.name??'').trim(),eligibility=String(input.eligibility??'').trim();
  if(!name||name.length>100||!eligibility||eligibility.length>500)throw new Error('Enter an offer name and clear eligibility rules (up to 500 characters).');
  if(!['festival','student','referral','new_member','renewal','custom'].includes(input.category))throw new Error('Choose a supported offer category.');
  if(!['percent','fixed'].includes(input.kind)||!Number.isSafeInteger(input.value)||input.value<1||input.kind==='percent'&&input.value>10000)throw new Error('Discount must be positive; percentages cannot exceed 100%.');
  if(!isIsoDate(input.startsOn)||!isIsoDate(input.endsOn)||input.endsOn<input.startsOn)throw new Error('Choose valid offer start and end dates.');
  if(!Array.isArray(input.eligiblePlanIds)||input.eligiblePlanIds.some(x=>!Number.isSafeInteger(x)||!db.prepare('SELECT 1 FROM plans WHERE id=?').get(x)))throw new Error('Choose valid eligible plans.');
  const limit=input.usageLimit??null;
  if(limit!==null&&(!Number.isSafeInteger(limit)||limit<1))throw new Error('Usage limit must be a positive whole number or empty.');
  if(typeof input.active!=='boolean'||typeof input.combinable!=='boolean')throw new Error('Choose the offer status and combination rule.');
  return db.transaction(()=>{
    const before=id?db.prepare('SELECT * FROM offers WHERE id=?').get(id):undefined;
    if(id&&!before)throw new Error('Offer not found.');
    const used=id?(db.prepare('SELECT COUNT(*) n FROM membership_offers WHERE offer_id=?').get(id) as {n:number}).n:0;
    if(limit!==null&&limit<used)throw new Error('Usage limit cannot be lower than previous uses.');
    const values=[name,input.category,eligibility,JSON.stringify([...new Set(input.eligiblePlanIds)]),input.kind,input.value,input.startsOn,input.endsOn,input.active?1:0,limit,input.combinable?1:0];
    const offerId=id??Number(db.prepare('INSERT INTO offers(name,category,eligibility,eligible_plan_ids,kind,value,starts_on,ends_on,active,usage_limit,combinable) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(...values).lastInsertRowid);
    if(id)db.prepare('UPDATE offers SET name=?,category=?,eligibility=?,eligible_plan_ids=?,kind=?,value=?,starts_on=?,ends_on=?,active=?,usage_limit=?,combinable=? WHERE id=?').run(...values,id);
    db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,before_json,after_json) VALUES('Owner',?,'offer',?,?,?)").run(id?'update':'create',String(offerId),before?JSON.stringify(before):null,JSON.stringify(input));
    return listOffers(db).find(o=>o.id===offerId)!;
  })();
}
export function quoteOffers(db:GymDatabase,memberId:number,planId:number|undefined,gross:number,ids:number[],confirmed:boolean,custom:number){
  if(!Array.isArray(ids)||ids.length>10||ids.some(id=>!Number.isSafeInteger(id))||new Set(ids).size!==ids.length)throw new Error('Choose each offer only once (maximum ten).');
  const today=businessDate(readSettings(db).timezone),all=listOffers(db);
  const selected=ids.map(id=>{const offer=all.find(o=>o.id===id);if(!offer)throw new Error('Selected offer not found.');return offer;});
  if(selected.length&&!confirmed)throw new Error('Confirm that the member meets every selected offer’s eligibility rules.');
  if((selected.length>1||custom>0)&&selected.some(o=>!o.combinable))throw new Error('These discounts cannot be combined. Remove the other offers or custom discount.');
  const details=selected.map(o=>{
    if(!o.active||today<o.starts_on||today>o.ends_on)throw new Error(`${o.name} is inactive or outside its offer dates.`);
    if(o.eligible_plan_ids.length&&(!planId||!o.eligible_plan_ids.includes(planId)))throw new Error(`${o.name} does not apply to this plan.`);
    if(o.usage_limit!==null&&o.used>=o.usage_limit)throw new Error(`${o.name} has reached its usage limit.`);
    if(o.category==='new_member'&&db.prepare('SELECT 1 FROM memberships WHERE member_id=?').get(memberId))throw new Error('New-member offers apply only to the first membership agreement.');
    if(o.category==='renewal'&&!db.prepare('SELECT 1 FROM memberships WHERE member_id=?').get(memberId))throw new Error('Renewal offers require an existing subscription.');
    return {id:o.id,name:o.name,category:o.category,eligibility:o.eligibility,kind:o.kind,value:o.value,amountPaise:discountAmount(gross,o)};
  });
  const total=details.reduce((sum,o)=>sum+o.amountPaise,custom);
  if(!Number.isSafeInteger(total)||total>gross)throw new Error('Combined discounts cannot exceed the original price.');
  return {details,total};
}
