import {readSettings} from './settings.ts';
import {memberPeriod,periodStatus,renewalStart,type Period,type MemberSummary} from '../shared/member-status.ts';
import {businessDate,isIsoDate} from '../shared/business.ts';
import type { GymDatabase } from './db.ts';
import { phoneForWrite, tryIndianPhone } from '../shared/phone.mjs';

export type MemberInput = {
  fullName: string; phone: string; email?: string; joinedDate: string; notes?: string; whatsappConsent?: boolean;
};

export function validateMember(input: MemberInput, existingPhone?:string) {
  if (!input.fullName?.trim()) throw new Error('Enter the member’s full name.');
  if(input.fullName.trim().length>150||(input.notes?.length??0)>5000)throw new Error('Member name must be at most 150 characters and notes at most 5,000.');
  if(input.email&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())||input.email.length>254))throw new Error('Enter a valid member email address.');
  const phone = phoneForWrite(input.phone??'',existingPhone);
  if (!isIsoDate(input.joinedDate??'')) throw new Error('Choose a valid joining date.');
  return phone;
}

export function createMember(db: GymDatabase, input: MemberInput) {
  const phone=validateMember(input);
  const duplicate = (db.prepare('SELECT phone FROM members WHERE archived_at IS NULL').all() as Array<{ phone: string }>).some(x => (tryIndianPhone(x.phone)??x.phone)===phone);
  if (duplicate) throw new Error('That phone number is already assigned to an active member.');
  const run = db.transaction(() => {
    const count = (db.prepare("SELECT COALESCE(MAX(id),0)+1 AS next FROM members").get() as { next: number }).next;
    const code = `MM-${String(count).padStart(5, '0')}`;
    const result = db.prepare(`INSERT INTO members(member_code,full_name,phone,email,joined_date,notes,whatsapp_consent)
      VALUES(?,?,?,?,?,?,?)`).run(code, input.fullName.trim(), phone, input.email?.trim() ?? '', input.joinedDate,
      input.notes?.trim() ?? '', input.whatsappConsent ? 1 : 0);
    const memberId = Number(result.lastInsertRowid);
    db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,after_json) VALUES('Owner','create','member',?,?)")
      .run(String(memberId), JSON.stringify({ memberCode: code, fullName: input.fullName.trim() }));
    return db.prepare('SELECT * FROM members WHERE id=?').get(memberId);
  });
  return run();
}

export function listMembers(db:GymDatabase,includeArchived=false,memberId?:number):MemberSummary[]{
  const today=businessDate(readSettings(db).timezone);
  const periods=db.prepare('SELECT id,member_id,start_date,expiry_date,state,plan_name,billing_due_date FROM memberships'+(memberId!==undefined?' WHERE member_id=?':'')).all(...(memberId!==undefined?[memberId]:[])) as Array<Period&{member_id:number}>;
  const rows=db.prepare(`WITH paid AS (SELECT charge_id,SUM(amount_paise) AS paid FROM invoice_settlements WHERE reversed_at IS NULL GROUP BY charge_id), ledger AS (
    SELECT c.member_id,COUNT(*) AS charge_count,SUM(c.amount_paise) AS total_charged_paise,SUM(COALESCE(p.paid,0)) AS total_paid_paise,SUM(c.amount_paise-COALESCE(p.paid,0)) AS balance_paise,
    MIN(CASE WHEN c.amount_paise>COALESCE(p.paid,0) THEN c.due_date END) AS oldest_open_due_date,
    MAX(CASE WHEN COALESCE(p.paid,0)>0 AND COALESCE(p.paid,0)<c.amount_paise THEN 1 ELSE 0 END) AS has_partial_charge,
    MAX(CASE WHEN COALESCE(p.paid,0)=0 AND c.amount_paise>0 THEN 1 ELSE 0 END) AS has_unpaid_charge,
    MAX(CASE WHEN c.due_date<? AND c.amount_paise>COALESCE(p.paid,0) THEN 1 ELSE 0 END) AS has_overdue_charge
    FROM charges c LEFT JOIN paid p ON p.charge_id=c.id GROUP BY c.member_id), visits AS (SELECT member_id,COUNT(*) AS attendance_count,MAX(visit_date) AS last_visit_date FROM attendance GROUP BY member_id)
    SELECT m.*,COALESCE(v.attendance_count,0) AS attendance_count,v.last_visit_date,COALESCE(l.charge_count,0) AS charge_count,COALESCE(l.total_charged_paise,0) AS total_charged_paise,COALESCE(l.total_paid_paise,0) AS total_paid_paise,COALESCE(l.balance_paise,0) AS balance_paise,l.oldest_open_due_date,COALESCE(l.has_partial_charge,0) AS has_partial_charge,COALESCE(l.has_unpaid_charge,0) AS has_unpaid_charge,COALESCE(l.has_overdue_charge,0) AS has_overdue_charge
    FROM members m LEFT JOIN ledger l ON l.member_id=m.id LEFT JOIN visits v ON v.member_id=m.id WHERE m.archived_at IS ${includeArchived?'NOT NULL':'NULL'} ${memberId!==undefined?'AND m.id=?':''} ORDER BY m.full_name COLLATE NOCASE`).all(today,...(memberId!==undefined?[memberId]:[])) as MemberSummary[];
  const grouped=new Map<number,Period[]>();for(const period of periods){const list=grouped.get(period.member_id)??[];list.push(period);grouped.set(period.member_id,list);}
  return rows.map(member=>{const history=grouped.get(member.id)??[],current=memberPeriod(history,today);return {...member,plan_name:current?.plan_name,start_date:current?.start_date,expiry_date:current?.expiry_date,membership_state:current?.state,billing_due_date:current?.billing_due_date,membership_status:periodStatus(current,today,history),renewal_start_date:renewalStart(history,today),has_membership:history.length>0,has_partial_charge:!!member.has_partial_charge,has_unpaid_charge:!!member.has_unpaid_charge,has_overdue_charge:!!member.has_overdue_charge};});
}

export function updateMember(db: GymDatabase, id: number, input: MemberInput) {
  const current = db.prepare('SELECT * FROM members WHERE id=?').get(id) as Record<string, unknown> | undefined;
  if (!current) throw new Error('Member not found.');
  const phone=validateMember(input,String(current.phone));
  const duplicate = phone!==current.phone&&(db.prepare('SELECT id,phone FROM members WHERE id<>? AND archived_at IS NULL').all(id) as Array<{ id: number; phone: string }>).some(x => (tryIndianPhone(x.phone)??x.phone)===phone);
  if (duplicate) throw new Error('That phone number is already assigned to another active member.');
  const after = { ...input, fullName: input.fullName.trim(), phone, email: input.email?.trim() ?? '', notes: input.notes?.trim() ?? '' };
  const run = db.transaction(() => {
    db.prepare(`UPDATE members SET full_name=?,phone=?,email=?,joined_date=?,notes=?,whatsapp_consent=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`)
      .run(after.fullName, after.phone, after.email, after.joinedDate, after.notes, input.whatsappConsent ? 1 : 0, id);
    db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,before_json,after_json) VALUES('Owner','update','member',?,?,?)")
      .run(String(id), JSON.stringify(current), JSON.stringify(after));
    return db.prepare('SELECT * FROM members WHERE id=?').get(id);
  });
  return run();
}

export function setArchived(db: GymDatabase, id: number, archived: boolean) {
  const current = db.prepare('SELECT * FROM members WHERE id=?').get(id) as Record<string, unknown> | undefined;
  if (!current) throw new Error('Member not found.');
  if(!archived){const phone=tryIndianPhone(String(current.phone))??String(current.phone);const conflict=(db.prepare('SELECT phone FROM members WHERE id<>? AND archived_at IS NULL').all(id) as Array<{phone:string}>).some(m=>(tryIndianPhone(m.phone)??m.phone)===phone);if(conflict)throw new Error('Another active member uses this phone number. Correct the archived profile’s number before restoring it.');}
  const stamp = archived ? new Date().toISOString() : null;
  db.transaction(()=>{
  db.prepare('UPDATE members SET archived_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(stamp, id);
  db.prepare("INSERT INTO audit_log(actor,action,entity,entity_id,before_json,after_json) VALUES('Owner',?,'member',?,?,?)")
    .run(archived ? 'archive' : 'restore', String(id), JSON.stringify(current), JSON.stringify({ ...current, archived_at: stamp }));
  })();
}
