import {ledgerHistory} from './ledger.ts';
import {freezeHistory,currentPolicy} from './policies.ts';
import type {GymDatabase} from './db.ts';
import {listMembers} from './members.ts';
import {listMemberCharges,listSubscriptions} from './billing.ts';
import {readSettings} from './settings.ts';
import {businessDate} from '../shared/business.ts';
import type {MemberProfile,ProfileCharge,ProfilePayment,ProfileSubscription,ProfileVisit} from '../shared/member-profile.ts';
export function getMemberProfile(db:GymDatabase,id:number):MemberProfile{
  if(!Number.isSafeInteger(id)||id<1)throw new Error('Choose a valid member.');
  return db.transaction(()=>{
    const found=db.prepare('SELECT archived_at FROM members WHERE id=?').get(id) as {archived_at:string|null}|undefined;
    if(!found)throw new Error('Member not found.');
    const member=listMembers(db,!!found.archived_at,id)[0]!;
    const today=businessDate(readSettings(db).timezone);
    const charges=listMemberCharges(db,id) as ProfileCharge[];
    const payments=db.prepare(`SELECT p.*,m.full_name,m.member_code,m.phone,COALESCE(c.description,'Unallocated advance') AS description FROM payments p JOIN members m ON m.id=p.member_id LEFT JOIN charges c ON c.id=p.charge_id WHERE p.member_id=? ORDER BY p.id DESC`).all(id) as ProfilePayment[];
    const reasons=new Map<number,string>();for(const row of db.prepare("SELECT a.entity_id,a.after_json FROM audit_log a JOIN memberships s ON a.entity_id=CAST(s.id AS TEXT) WHERE a.entity='membership' AND a.action='create' AND s.member_id=? ORDER BY a.id").all(id) as Array<{entity_id:string;after_json:string}>){try{const reason=JSON.parse(row.after_json)?.dateOverrideReason;if(typeof reason==='string')reasons.set(Number(row.entity_id),reason);}catch{}}
    const subscriptions=(listSubscriptions(db,id) as ProfileSubscription[]).map(s=>({...s,date_override_reason:reasons.get(s.id)||'',freezes:freezeHistory(db,s.id),freeze_policy:(db.prepare('SELECT policy_json FROM membership_terms WHERE membership_id=?').get(s.id) as {policy_json:string}|undefined)?.policy_json??null}));
    const attendance=db.prepare('SELECT * FROM attendance WHERE member_id=? ORDER BY visit_date DESC,id DESC').all(id) as ProfileVisit[];
    return {member,ledger:ledgerHistory(db,id),today,charges,payments,subscriptions,attendance,overdue_paise:charges.filter(c=>c.due_date<today&&c.balance_paise>0).reduce((total,c)=>total+c.balance_paise,0),policies:{pause:'Status-only pause adds no days. Approved freezes may extend expiry on manual resume under saved terms; charges and due dates do not change.',attendance:`Actual visits only; archived profiles must be restored. Grace ${currentPolicy(db).graceDays} days; beyond-expiry access ${currentPolicy(db).allowExpired?'allowed':'blocked'}; paused access ${currentPolicy(db).allowPaused?'allowed':'blocked'}.`,renewal:'Renewals start after the latest non-cancelled, non-paused agreement, or today after expiry. A plan change may use an explicitly reviewed earlier start.',billing:'Payment due and membership expiry are independent. Selecting a plan records no payment. Earlier prices and discounts remain as agreed.'}};
  })();
}
