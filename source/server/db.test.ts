import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openDatabase } from './db.ts';
import { createMember, listMembers } from './members.ts';

test('database migration upgrades an older payments table without replacing member records', () => {
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'gymos-migration-'));
  const file=path.join(directory,'gymos.sqlite');
  let db=openDatabase(file);
  createMember(db,{fullName:'Retained Member',phone:'+91 90000 12345',joinedDate:'2026-10-25'});
  db.exec('DROP VIEW IF EXISTS invoice_settlements;ALTER TABLE payments DROP COLUMN payment_date; DELETE FROM schema_migrations;');
  db.close();

  db=openDatabase(file);
  const columns=db.prepare('PRAGMA table_info(payments)').all() as Array<{name:string}>;
  const versions=db.prepare('SELECT version FROM schema_migrations ORDER BY version').all() as Array<{version:number}>;
  assert.ok(columns.some(column=>column.name==='payment_date'));
  assert.deepEqual(versions.map(row=>row.version),[1,2,3,4,5,6]);
  assert.equal((listMembers(db) as Array<{full_name:string}>)[0]?.full_name,'Retained Member');
  db.close();
  fs.rmSync(directory,{recursive:true,force:true});
});

test('newer database schemas are refused without modification',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'gymos-future-'));const file=path.join(directory,'gymos.sqlite');
  const db=openDatabase(file);createMember(db,{fullName:'Future Member',phone:'+91 90000 44444',joinedDate:'2026-10-25'});db.prepare('INSERT INTO schema_migrations(version) VALUES (99)').run();db.close();
  const before=fs.readFileSync(file);assert.throws(()=>openDatabase(file),/newer app version/);assert.deepEqual(fs.readFileSync(file),before);fs.rmSync(directory,{recursive:true,force:true});
});
