import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openDatabase } from './db.ts';
import { createMember, listMembers, setArchived, updateMember } from './members.ts';

test('member records persist through SQLite and receive a unique member code', () => {
  const db = openDatabase(':memory:');
  const first = createMember(db, { fullName: 'Asha Rao', phone: '+91 98765 43210', joinedDate: '2026-10-25', whatsappConsent: true });
  const second = createMember(db, { fullName: 'Kabir Singh', phone: '+91 98765 43211', joinedDate: '2026-10-25' });
  assert.equal((first as { member_code: string }).member_code, 'MM-00001');
  assert.equal((second as { member_code: string }).member_code, 'MM-00002');
  assert.equal((listMembers(db) as unknown[]).length, 2);
  db.close();
});

test('member creation rejects duplicate normalized phone numbers', () => {
  const db = openDatabase(':memory:');
  createMember(db, { fullName: 'Asha Rao', phone: '+91 98765 43210', joinedDate: '2026-10-25' });
  assert.throws(() => createMember(db, { fullName: 'Asha Duplicate', phone: '91 (987) 654-3210', joinedDate: '2026-10-25' }), /already assigned/);
  db.close();
});

test('member edits are audited and archive/restore retains the profile', () => {
  const db = openDatabase(':memory:');
  const item = createMember(db, { fullName: 'Asha Rao', phone: '+91 98765 43210', joinedDate: '2026-10-25' }) as { id: number };
  updateMember(db, item.id, { fullName: 'Asha R.', phone: '+91 98765 43210', joinedDate: '2026-10-25', notes: 'Updated profile' });
  setArchived(db, item.id, true);
  assert.equal((listMembers(db) as unknown[]).length, 0);
  assert.equal((listMembers(db, true) as unknown[]).length, 1);
  setArchived(db, item.id, false);
  assert.equal((listMembers(db) as Array<{ full_name: string }>)[0]?.full_name, 'Asha R.');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM audit_log').get() as { count: number }).count, 4);
  db.close();
});

test('invalid member data is rejected before writing', () => {
  const db = openDatabase(':memory:');
  assert.throws(() => createMember(db, { fullName: '', phone: '123', joinedDate: 'today' }), /full name/);
  assert.equal((listMembers(db) as unknown[]).length, 0);
  db.close();
});

test('member records survive closing and reopening the SQLite file', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gymos-persistence-'));
  const file = path.join(directory, 'gymos.sqlite');
  let db = openDatabase(file);
  createMember(db, { fullName: 'Saved Member', phone: '+91 98765 43210', joinedDate: '2026-10-25' });
  db.close();
  db = openDatabase(file);
  assert.equal((listMembers(db) as Array<{ full_name: string }>)[0]?.full_name, 'Saved Member');
  db.close();
  fs.rmSync(directory, { recursive: true, force: true });
});

test('canonical phones are stored and ambiguous existing records are preserved on edit',()=>{
 const db=openDatabase(':memory:');const first=createMember(db,{fullName:'Fictional Member',phone:'9876543210',joinedDate:'2026-10-26'}) as {id:number;phone:string};assert.equal(first.phone,'+919876543210');
 assert.throws(()=>createMember(db,{fullName:'Duplicate',phone:'919876543210',joinedDate:'2026-10-26'}),/already assigned/);
 db.prepare('UPDATE members SET phone=? WHERE id=?').run('Ambiguous saved value',first.id);
 updateMember(db,first.id,{fullName:'Edited fictional name',phone:'Ambiguous saved value',joinedDate:'2026-10-26'});
 assert.equal((db.prepare('SELECT phone FROM members WHERE id=?').get(first.id) as {phone:string}).phone,'Ambiguous saved value');
 assert.throws(()=>updateMember(db,first.id,{fullName:'Test',phone:'bad new value',joinedDate:'2026-10-26'}));
 updateMember(db,first.id,{fullName:'Test',phone:'9876543210',joinedDate:'2026-10-26'});
 assert.equal((db.prepare('SELECT phone FROM members WHERE id=?').get(first.id) as {phone:string}).phone,'+919876543210');db.close();
});
