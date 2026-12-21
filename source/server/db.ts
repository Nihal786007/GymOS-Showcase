import {defaultWorkspaceDatabasePath} from '../shared/profile.mjs';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export type GymDatabase = Database.Database;
export const CURRENT_SCHEMA_VERSION=6;

export function assertSupportedSchema(db:GymDatabase){
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_migrations'").get()){
    const row=db.prepare('SELECT COALESCE(MAX(version),0) AS version FROM schema_migrations').get() as {version:number};
    if(row.version>CURRENT_SCHEMA_VERSION)throw new Error('This database belongs to a newer app version. Install that version; existing records have not been changed.');
    if(row.version>=6){
      for(const [table,required] of Object.entries({owner_account:['owner_name','username'],owner_recovery:['digest'],owner_recovery_limit:['id','attempts','blocked_until']})){
        const columns=db.prepare(`PRAGMA table_info(${table})`).all() as Array<{name:string}>;
        if(required.some(name=>!columns.some(column=>column.name===name)))throw new Error('The owner security schema is incomplete. No records were replaced.');
      }
    }
    if(row.version>=5){for(const [table,columns] of Object.entries({credit_allocations:['id','advance_id','charge_id','amount_paise','allocation_date','reversed_at','reversal_reason'],refunds:['id','payment_id','amount_paise','refund_date','reason','reversed_at','reversal_reason'],ledger_requests:['request_key','kind','request_hash','result_json'],membership_terms:['membership_id','policy_json'],membership_freezes:['id','membership_id','start_date','resume_due','resumed_on','original_expiry','extension_days','reason','policy_json']})){const names=db.prepare(`PRAGMA table_info(${table})`).all() as Array<{name:string}>;if(columns.some(c=>!names.some(n=>n.name===c)))throw new Error('Incomplete finance/policy backup schema. No records were replaced.');}if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='view' AND name='invoice_settlements'").get())throw new Error('The backup is incompatible: missing invoice settlement view.');}
    if(row.version>=3){for(const [table,required] of Object.entries({plans:['duration_unit','duration_value','joining_fee_paise','active'],memberships:['joining_fee_paise','discount_details_json','request_key','request_hash'],offers:['id','name','category','eligibility','eligible_plan_ids','kind','value','starts_on','ends_on','active','usage_limit','combinable'],membership_offers:['membership_id','offer_id','snapshot_json']})){const columns=db.prepare(`PRAGMA table_info(${table})`).all() as Array<{name:string}>;if(required.some(name=>!columns.some(c=>c.name===name)))throw new Error('This database is marked current but its plan/offer schema is incomplete. No records were replaced.');}}
    if(row.version>=2&&(!((db.prepare('PRAGMA table_info(gym_settings)').all() as Array<{name:string}>).some(c=>c.name==='profile_json'))||!((db.prepare('PRAGMA table_info(payments)').all() as Array<{name:string}>).some(c=>c.name==='request_key'))))throw new Error('This database is marked current but its gym settings are incompatible. No records were replaced.');
    if(row.version>=1){
      const columns=db.prepare('PRAGMA table_info(payments)').all() as Array<{name:string}>;
      if(!columns.some(column=>column.name==='payment_date'))throw new Error('This database is marked current but its payments table is incompatible: payment_date is missing. No records were replaced. Restore a verified backup.');
    }
  }
}

export function openDatabase(file = process.env.GYMOS_DB_PATH ?? defaultDatabasePath()): GymDatabase {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  try {
  assertSupportedSchema(db);
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = FULL');
  if (file !== ':memory:') db.pragma('journal_mode = WAL');
  const legacy=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='members'").get();
  const migrations=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_migrations'").get();
  const applied=migrations?db.prepare('SELECT 1 FROM schema_migrations WHERE version=?').get(CURRENT_SCHEMA_VERSION):undefined;
  if(legacy&&!applied&&file!==':memory:'){
    const folder=path.join(path.dirname(file),'backups');fs.mkdirSync(folder,{recursive:true});
    const copy=path.join(folder,`pre-migration-${new Date().toISOString().replace(/[:.]/g,'-')}-${process.pid}.sqlite`);
    db.prepare('VACUUM INTO ?').run(copy);
    // Confirm the safety copy can actually be opened before changing the schema.
    const verified=new Database(copy,{readonly:true,fileMustExist:true});
    try{
      if(verified.pragma('integrity_check',{simple:true})!=='ok')throw new Error('Pre-migration backup integrity failed. No schema migration was started.');
      for(const table of ['owner_account','gym_settings','members','plans','memberships','charges','payments','attendance','audit_log','offers','membership_offers','schema_migrations','credit_allocations','refunds','ledger_requests','membership_terms','membership_freezes']){
        if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)){
          const original=db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as {n:number};
          const saved=verified.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as {n:number};
          if(original.n!==saved.n)throw new Error('Pre-migration backup row counts differ. No schema migration was started.');
        }
      }
    }finally{verified.close();}
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS owner_account (
      id INTEGER PRIMARY KEY CHECK (id = 1), salt TEXT NOT NULL, password_hash TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS gym_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1), gym_name TEXT NOT NULL DEFAULT 'Your gym',
      phone TEXT NOT NULL DEFAULT '', reminder_template TEXT NOT NULL DEFAULT '', currency TEXT NOT NULL DEFAULT 'INR'
    );
    INSERT OR IGNORE INTO gym_settings(id) VALUES (1);
    CREATE TABLE IF NOT EXISTS plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, duration_days INTEGER NOT NULL CHECK(duration_days > 0),
      fee_paise INTEGER NOT NULL CHECK(fee_paise >= 0), description TEXT NOT NULL DEFAULT '', archived_at TEXT
    );
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT, member_code TEXT NOT NULL UNIQUE, full_name TEXT NOT NULL,
      phone TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', joined_date TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
      whatsapp_consent INTEGER NOT NULL DEFAULT 0 CHECK(whatsapp_consent IN (0,1)),
      archived_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS members_name_idx ON members(full_name);
    CREATE INDEX IF NOT EXISTS members_phone_idx ON members(phone);
    CREATE TABLE IF NOT EXISTS memberships (
      id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER NOT NULL REFERENCES members(id), plan_id INTEGER REFERENCES plans(id),
      plan_name TEXT NOT NULL, start_date TEXT NOT NULL, expiry_date TEXT NOT NULL, billing_due_date TEXT NOT NULL,
      fee_paise INTEGER NOT NULL CHECK(fee_paise >= 0), discount_paise INTEGER NOT NULL DEFAULT 0 CHECK(discount_paise >= 0),
      state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','paused','cancelled','completed')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS memberships_member_idx ON memberships(member_id, id DESC);
    CREATE TABLE IF NOT EXISTS charges (
      id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER NOT NULL REFERENCES members(id),
      membership_id INTEGER REFERENCES memberships(id), description TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise >= 0),
      due_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER NOT NULL REFERENCES members(id), charge_id INTEGER REFERENCES charges(id),
      amount_paise INTEGER NOT NULL CHECK(amount_paise > 0), method TEXT NOT NULL CHECK(method IN ('cash','upi','bank_transfer','card','other')),
      transaction_ref TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', recorded_by TEXT NOT NULL DEFAULT 'Owner',
      payment_date TEXT NOT NULL DEFAULT '1970-01-01', reversed_at TEXT, reversal_reason TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS payments_member_idx ON payments(member_id, created_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS payments_ref_unique ON payments(method, transaction_ref)
      WHERE transaction_ref <> '' AND reversed_at IS NULL;
    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER NOT NULL REFERENCES members(id), checkin_at TEXT NOT NULL,
      visit_date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', UNIQUE(member_id, visit_date)
    );
    CREATE INDEX IF NOT EXISTS attendance_date_idx ON attendance(visit_date DESC);
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL,
      entity_id TEXT NOT NULL, before_json TEXT, after_json TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  runMigrations(db);
  return db;
  } catch(error) { db.close(); throw error; }
}

export function runMigrations(db: GymDatabase) {
  assertSupportedSchema(db);
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  const applied = new Set((db.prepare('SELECT version FROM schema_migrations').all() as Array<{version:number}>).map(row=>row.version));
  if (!applied.has(1)) {
    const migration = db.transaction(() => {
      const paymentColumns = db.prepare('PRAGMA table_info(payments)').all() as Array<{ name: string }>;
      if (!paymentColumns.some(column => column.name === 'payment_date')) {
        db.exec("ALTER TABLE payments ADD COLUMN payment_date TEXT NOT NULL DEFAULT '1970-01-01'");
        db.exec("UPDATE payments SET payment_date=date(created_at,'+5 hours','+30 minutes') WHERE payment_date='1970-01-01'");
      }
      db.prepare('INSERT INTO schema_migrations(version) VALUES (1)').run();
    });
    migration();
  }
  if(!applied.has(2)){db.transaction(()=>{const columns=db.prepare('PRAGMA table_info(gym_settings)').all() as Array<{name:string}>;if(!columns.some(c=>c.name==='profile_json'))db.exec("ALTER TABLE gym_settings ADD COLUMN profile_json TEXT NOT NULL DEFAULT '{}'");const paymentColumns=db.prepare('PRAGMA table_info(payments)').all() as Array<{name:string}>;if(!paymentColumns.some(c=>c.name==='request_key'))db.exec("ALTER TABLE payments ADD COLUMN request_key TEXT NOT NULL DEFAULT ''");db.exec("CREATE UNIQUE INDEX IF NOT EXISTS payments_request_key ON payments(request_key) WHERE request_key<>''");db.prepare('INSERT INTO schema_migrations(version) VALUES(2)').run();})();}
  if(!applied.has(3))db.transaction(()=>{
    const add=(table:string,column:string,definition:string)=>{if(!(db.prepare(`PRAGMA table_info(${table})`).all() as Array<{name:string}>).some(c=>c.name===column))db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);};
    add('plans','duration_unit',"TEXT NOT NULL DEFAULT 'days'");add('plans','duration_value','INTEGER NOT NULL DEFAULT 30');
    db.exec("UPDATE plans SET duration_value=duration_days WHERE duration_unit='days'");
    add('plans','joining_fee_paise','INTEGER NOT NULL DEFAULT 0');add('plans','active','INTEGER NOT NULL DEFAULT 1');
    add('memberships','joining_fee_paise','INTEGER NOT NULL DEFAULT 0');add('memberships','discount_details_json',"TEXT NOT NULL DEFAULT '[]'");
    add('memberships','request_key',"TEXT NOT NULL DEFAULT ''");add('memberships','request_hash',"TEXT NOT NULL DEFAULT ''");
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS memberships_request_key ON memberships(request_key) WHERE request_key<>''");
    db.exec(`CREATE TABLE IF NOT EXISTS offers(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,category TEXT NOT NULL,eligibility TEXT NOT NULL,eligible_plan_ids TEXT NOT NULL DEFAULT '[]',kind TEXT NOT NULL CHECK(kind IN ('percent','fixed')),value INTEGER NOT NULL CHECK(value>0),starts_on TEXT NOT NULL,ends_on TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),usage_limit INTEGER,combinable INTEGER NOT NULL DEFAULT 0 CHECK(combinable IN (0,1)));
      CREATE TABLE IF NOT EXISTS membership_offers(membership_id INTEGER NOT NULL REFERENCES memberships(id),offer_id INTEGER NOT NULL REFERENCES offers(id),snapshot_json TEXT NOT NULL,PRIMARY KEY(membership_id,offer_id));`);
    db.prepare('INSERT INTO schema_migrations(version) VALUES(3)').run();
  })();
  // Compatibility marker: older binaries do not enforce new-member offer eligibility.
  // No historical business rows or table definitions change in this migration.
  if(!applied.has(4))db.transaction(()=>{db.prepare('INSERT INTO schema_migrations(version) VALUES(4)').run();})();
  if(!applied.has(5))db.transaction(()=>{
    db.exec(`CREATE TABLE IF NOT EXISTS credit_allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,advance_id INTEGER NOT NULL REFERENCES payments(id),charge_id INTEGER NOT NULL REFERENCES charges(id),amount_paise INTEGER NOT NULL CHECK(amount_paise>0),allocation_date TEXT NOT NULL,reversed_at TEXT,reversal_reason TEXT NOT NULL DEFAULT '');
      CREATE TABLE IF NOT EXISTS refunds(id INTEGER PRIMARY KEY AUTOINCREMENT,payment_id INTEGER NOT NULL REFERENCES payments(id),amount_paise INTEGER NOT NULL CHECK(amount_paise>0),refund_date TEXT NOT NULL,reason TEXT NOT NULL,reversed_at TEXT,reversal_reason TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE IF NOT EXISTS ledger_requests(request_key TEXT PRIMARY KEY,kind TEXT NOT NULL,request_hash TEXT NOT NULL,result_json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS membership_terms(membership_id INTEGER PRIMARY KEY REFERENCES memberships(id),policy_json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS membership_freezes(id INTEGER PRIMARY KEY AUTOINCREMENT,membership_id INTEGER NOT NULL REFERENCES memberships(id),start_date TEXT NOT NULL,resume_due TEXT NOT NULL,resumed_on TEXT,original_expiry TEXT NOT NULL,extension_days INTEGER NOT NULL DEFAULT 0,reason TEXT NOT NULL,policy_json TEXT NOT NULL);
      CREATE UNIQUE INDEX IF NOT EXISTS one_open_freeze ON membership_freezes(membership_id) WHERE resumed_on IS NULL;
      CREATE VIEW IF NOT EXISTS invoice_settlements AS SELECT p.id,p.member_id,p.charge_id,p.amount_paise-COALESCE((SELECT SUM(amount_paise) FROM refunds WHERE payment_id=p.id AND reversed_at IS NULL),0) AS amount_paise,p.payment_date,p.reversed_at FROM payments p WHERE p.charge_id IS NOT NULL AND p.reversed_at IS NULL
      UNION ALL SELECT -a.id,p.member_id,a.charge_id,a.amount_paise,a.allocation_date AS payment_date,a.reversed_at FROM credit_allocations a JOIN payments p ON p.id=a.advance_id WHERE a.reversed_at IS NULL AND p.reversed_at IS NULL;`);
    db.prepare('INSERT INTO schema_migrations(version) VALUES(5)').run();
  })();
  if(!applied.has(6))db.transaction(()=>{
    const columns=db.prepare('PRAGMA table_info(owner_account)').all() as Array<{name:string}>;
    if(!columns.some(column=>column.name==='owner_name'))db.exec("ALTER TABLE owner_account ADD COLUMN owner_name TEXT NOT NULL DEFAULT 'Gym Owner'");
    if(!columns.some(column=>column.name==='username'))db.exec("ALTER TABLE owner_account ADD COLUMN username TEXT NOT NULL DEFAULT ''");
    db.exec(`CREATE TABLE IF NOT EXISTS owner_recovery(digest TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS owner_recovery_limit(id INTEGER PRIMARY KEY CHECK(id=1), attempts INTEGER NOT NULL, blocked_until INTEGER NOT NULL);`);
    db.prepare('INSERT INTO schema_migrations(version) VALUES(6)').run();
  })();
}

export function defaultDatabasePath() {return defaultWorkspaceDatabasePath();}
