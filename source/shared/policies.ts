import {isIsoDate} from './business.ts';
export type MembershipPolicy={graceDays:number;allowExpired:boolean;allowPaused:boolean;freezeEnabled:boolean;maxFreezeDays:number;extendFreeze:boolean};
export const DEFAULT_POLICY:MembershipPolicy={graceDays:0,allowExpired:true,allowPaused:true,freezeEnabled:false,maxFreezeDays:0,extendFreeze:false};
export function parsePolicy(value:unknown):MembershipPolicy{
  const p=typeof value==='string'?JSON.parse(value):value;
  if(!p||typeof p!=='object'||Array.isArray(p))throw new Error('Choose valid membership policies.');
  const r={...DEFAULT_POLICY,...p} as MembershipPolicy;
  for(const key of ['graceDays','maxFreezeDays'] as const)if(!Number.isSafeInteger(r[key])||r[key]<0||r[key]>365)throw new Error('Grace and maximum freeze must be 0–365 days.');
  for(const key of ['allowExpired','allowPaused','freezeEnabled','extendFreeze'] as const)if(typeof r[key]!=='boolean')throw new Error('Choose valid policy switches.');
  return r;
}
export function dayDifference(start:string,end:string){if(!isIsoDate(start)||!isIsoDate(end))throw new Error('Choose valid dates.');return Math.round((Date.parse(end+'T12:00:00Z')-Date.parse(start+'T12:00:00Z'))/86400000);}
