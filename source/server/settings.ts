import {parsePolicy} from '../shared/policies.ts';
import {createHash} from 'node:crypto';
import type {GymDatabase} from './db.ts';
import {CURRENCIES,DEFAULT_BUSINESS,safeLogo,type BusinessSettings} from '../shared/business.ts';
import {phoneForWrite} from '../shared/phone.mjs';
import {resolveTheme} from '../shared/themes.ts';
export function readSettings(db:GymDatabase):BusinessSettings{const row=db.prepare('SELECT * FROM gym_settings WHERE id=1').get() as {gym_name:string;phone:string;reminder_template:string;currency:string;profile_json?:string};if(!row)throw new Error('The gym settings record is missing. Restore a verified backup.');let profile:Partial<BusinessSettings>={};try{const parsed=JSON.parse(row.profile_json||'{}');if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error();profile=parsed;}catch{throw new Error('The saved gym branding is invalid. Restore a verified backup.');}for(const key of Object.keys(DEFAULT_BUSINESS) as Array<keyof BusinessSettings>){if(profile[key]!==undefined&&typeof profile[key]!=='string')throw new Error('The saved gym branding contains an invalid field.');}if(profile.logo_data_url&&!safeLogo(profile.logo_data_url))throw new Error('The saved gym logo is invalid.');if(!CURRENCIES.includes(row.currency as BusinessSettings['currency']))throw new Error('The saved currency is not supported.');if(profile.timezone){try{new Intl.DateTimeFormat('en-IN',{timeZone:profile.timezone}).format(new Date());}catch{throw new Error('The saved timezone is invalid.');}}const settings:BusinessSettings={...DEFAULT_BUSINESS,...profile,gym_name:row.gym_name,phone:row.phone,reminder_template:row.reminder_template,currency:row.currency as BusinessSettings['currency'],logo_data_url:safeLogo(profile.logo_data_url||'')};validatePreferences(settings);return settings;}
function field(input:Record<string,unknown>,key:string,old:string,max:number){const value=input[key]===undefined?old:String(input[key]).trim();if(value.length>max)throw new Error(`${key.replaceAll('_',' ')} is too long (maximum ${max} characters).`);return value;}
export function saveSettings(db:GymDatabase,input:Record<string,unknown>){const before=readSettings(db);const next={...before};next.gym_name=field(input,'gym_name',before.gym_name,100);if(!next.gym_name)throw new Error('Enter a gym name.');for(const key of ['phone','whatsapp_phone'] as const){const value=field(input,key,before[key],40);next[key]=value?phoneForWrite(value,before[key]):'';}
for(const [key,max] of [['membership_policy',500],['tagline',160],['theme_preset',40],['accent_color',7],['payment_methods',100],['due_offset_days',3],['whatsapp_reminders',8],['address',500],['email',254],['receipt_header',200],['receipt_footer',1000],['reminder_template',2000],['timezone',80],['logo_data_url',280000]] as const)next[key]=field(input,key,before[key],max);
validatePreferences(next);
if(next.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email))throw new Error('Enter a valid business email address.');
try{new Intl.DateTimeFormat('en-IN',{timeZone:next.timezone}).format(new Date());}catch{throw new Error('Choose a valid timezone, such as Asia/Kolkata.');}
const currency=field(input,'currency',before.currency,3);if(!CURRENCIES.includes(currency as typeof next.currency))throw new Error('Choose a supported currency.');next.currency=currency as typeof next.currency;
if(next.currency!==before.currency&&db.prepare('SELECT 1 FROM plans UNION ALL SELECT 1 FROM charges UNION ALL SELECT 1 FROM payments LIMIT 1').get())throw new Error('Currency cannot change after plans or financial records exist. Use a separate gym workspace; existing amounts must not be relabelled.');
if(next.logo_data_url){const clean=safeLogo(next.logo_data_url);if(!clean)throw new Error('Choose a PNG or JPEG logo smaller than 200 KB.');const bytes=Buffer.from(clean.split(',')[1]!,'base64');const png=clean.startsWith('data:image/png;')&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));const jpeg=clean.startsWith('data:image/jpeg;')&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;if(bytes.length>200*1024||(!png&&!jpeg))throw new Error('Choose a valid PNG or JPEG logo smaller than 200 KB.');}
if(/[\r\n\x00-\x1f]/.test(next.gym_name))throw new Error('Use one line for the gym name.');
if(next.gym_name!==before.gym_name&&before.gym_name){
  const escaped=before.gym_name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const previousName=new RegExp('(?<![\\p{L}\\p{N}])'+escaped+'(?![\\p{L}\\p{N}])','giu');
  for(const key of ['reminder_template','receipt_header','receipt_footer'] as const)next[key]=next[key].replace(previousName,'{gym_name}');
}
const {gym_name,phone,reminder_template,currency:money,...profile}=next;const audit=(value:BusinessSettings)=>({...value,logo_data_url:value.logo_data_url?`sha256:${createHash('sha256').update(value.logo_data_url).digest('hex')}`:''});
db.transaction(()=>{db.prepare('UPDATE gym_settings SET gym_name=?,phone=?,reminder_template=?,currency=?,profile_json=? WHERE id=1').run(gym_name,phone,reminder_template,money,JSON.stringify(profile));db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,before_json,after_json) VALUES('Owner','update','settings','1',?,?)").run(JSON.stringify(audit(before)),JSON.stringify(audit(next)));})();return next;
}

function validatePreferences(value:BusinessSettings){
parsePolicy(value.membership_policy);
resolveTheme(value.theme_preset,value.accent_color);
const methods=value.payment_methods.split(',');if(!methods.length||new Set(methods).size!==methods.length||methods.some(m=>!['cash','upi','bank_transfer','card','other'].includes(m)))throw new Error('Choose at least one supported payment method without duplicates.');
if(!/^\d{1,3}$/.test(value.due_offset_days)||Number(value.due_offset_days)>365)throw new Error('Payment due offset must be between 0 and 365 days.');
if(!['enabled','disabled'].includes(value.whatsapp_reminders))throw new Error('Choose whether WhatsApp reminders are enabled.');
if(!['welcome','gym','contact','owner','theme','plans','payments','dates','reminders','backup','review','complete'].includes(value.onboarding_step))throw new Error('The saved setup progress is invalid. Restore a verified backup.');
}
