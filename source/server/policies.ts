import type {GymDatabase} from './db.ts';
import {readSettings} from './settings.ts';
import {parsePolicy,dayDifference} from '../shared/policies.ts';
import {businessDate,isIsoDate} from '../shared/business.ts';
import {addDateDays} from '../shared/membership.ts';
import {memberPeriod,periodStatus,type Period} from '../shared/member-status.ts';
import {audit} from './ledger.ts';
export const currentPolicy=(db:GymDatabase)=>parsePolicy(readSettings(db).membership_policy);
export function snapshotTerms(db:GymDatabase,id:number){db.prepare('INSERT INTO membership_terms VALUES(?,?)').run(id,JSON.stringify(currentPolicy(db)));}
export function attendanceAllowed(db:GymDatabase,memberId:number,date:string){
  const member=db.prepare('SELECT archived_at FROM members WHERE id=?').get(memberId) as {archived_at:string|null}|undefined;if(!member||member.archived_at)throw new Error('Active member not found. Restore archived profiles first.');
  const policy=currentPolicy(db),periods=db.prepare('SELECT * FROM memberships WHERE member_id=?').all(memberId) as Period[],period=memberPeriod(periods,date),status=periodStatus(period,date,periods);
  const freeze=db.prepare('SELECT * FROM membership_freezes f JOIN memberships s ON s.id=f.membership_id WHERE s.member_id=? AND f.start_date<=? AND (f.resumed_on IS NULL OR f.resumed_on>?)').get(memberId,date,date);
  if((freeze||period?.state==='paused')&&!policy.allowPaused)throw new Error('Paused-member check-in is disabled in Membership policies.');
  if(status==='Active'||status==='Paused')return;
  if(status==='Expired'&&period&&date<=addDateDays(period.expiry_date,policy.graceDays))return;
  if(!policy.allowExpired)throw new Error('No active membership or expiry grace remains. Renew before check-in, or review Membership policies.');
}
export function freezeMembership(db:GymDatabase,id:number,input:{resumeDue:string;reason:string;approveLegacy?:boolean}){
  return db.transaction(()=>{
    const s=db.prepare("SELECT s.*,m.archived_at FROM memberships s JOIN members m ON m.id=s.member_id WHERE s.id=?").get(id) as {member_id:number;start_date:string;expiry_date:string;state:string;archived_at:string|null}|undefined;
    const today=businessDate(readSettings(db).timezone),reason=input.reason?.trim();
    if(!s||s.archived_at||s.state!=='active'||s.start_date>today||s.expiry_date<today)throw new Error('Freeze requires a current active agreement and restored member.');
    if(!reason||reason.length>500||!isIsoDate(input.resumeDue)||input.resumeDue<=today)throw new Error('Enter a reason and a later resume date.');
    const terms=db.prepare('SELECT policy_json FROM membership_terms WHERE membership_id=?').get(id) as {policy_json:string}|undefined;
    if(!terms&&!input.approveLegacy)throw new Error('Explicitly approve the current freeze policy for this older agreement.');
    const policy=input.approveLegacy?currentPolicy(db):parsePolicy(terms!.policy_json),days=dayDifference(today,input.resumeDue);
    if(!policy.freezeEnabled)throw new Error('Approved freeze is disabled under this agreement’s saved terms. A status-only pause remains available.');
    if(policy.maxFreezeDays&&days>policy.maxFreezeDays)throw new Error('Freeze exceeds the saved maximum duration.');
    const extended=addDateDays(s.expiry_date,policy.extendFreeze?days:0);
    if(policy.extendFreeze&&db.prepare("SELECT 1 FROM memberships WHERE member_id=? AND id<>? AND state IN ('active','paused') AND start_date>? AND start_date<=?").get(s.member_id,id,today,extended))throw new Error('Extension would overlap a scheduled agreement. Review that agreement first.');
    const r=db.prepare('INSERT INTO membership_freezes(membership_id,start_date,resume_due,original_expiry,reason,policy_json) VALUES(?,?,?,?,?,?)').run(id,today,input.resumeDue,s.expiry_date,reason,JSON.stringify(policy));db.prepare("UPDATE memberships SET state='paused' WHERE id=?").run(id);audit(db,'approve_freeze','membership',id,s,{...input,policy,startDate:today});return {id:Number(r.lastInsertRowid),maximumExtensionDays:policy.extendFreeze?days:0};
  })();
}
export function resumeFreeze(db:GymDatabase,id:number){return db.transaction(()=>{
  const f=db.prepare('SELECT * FROM membership_freezes WHERE membership_id=? AND resumed_on IS NULL').get(id) as {id:number;start_date:string;resume_due:string;original_expiry:string;policy_json:string}|undefined;if(!f)return false;
  const today=businessDate(readSettings(db).timezone),policy=parsePolicy(f.policy_json),days=policy.extendFreeze?Math.max(0,Math.min(dayDifference(f.start_date,today),dayDifference(f.start_date,f.resume_due))):0;
  const s=db.prepare('SELECT s.*,m.archived_at FROM memberships s JOIN members m ON m.id=s.member_id WHERE s.id=?').get(id) as {archived_at:string|null;member_id:number};if(s.archived_at)throw new Error('Restore the member before resuming.');
  const expiry=addDateDays(f.original_expiry,days);
  if(days&&db.prepare("SELECT 1 FROM memberships WHERE member_id=? AND id<>? AND state IN ('active','paused') AND start_date>? AND start_date<=?").get(s.member_id,id,f.start_date,expiry))throw new Error('A newer scheduled agreement overlaps this extension. Review it before resuming.');
  db.prepare('UPDATE membership_freezes SET resumed_on=?,extension_days=? WHERE id=?').run(today,days,f.id);db.prepare("UPDATE memberships SET state='active',expiry_date=? WHERE id=?").run(expiry,id);audit(db,'resume_freeze','membership',id,f,{resumedOn:today,extensionDays:days,expiry});return true;
})();}
export function freezeHistory(db:GymDatabase,id:number){return db.prepare('SELECT * FROM membership_freezes WHERE membership_id=? ORDER BY id DESC').all(id) as Array<{id:number;start_date:string;resume_due:string;resumed_on:string|null;extension_days:number}>;}
