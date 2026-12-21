import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { GymDatabase } from './db.ts';

const scrypt = promisify(scryptCallback);
const sessions = new Map<string, number>();
const failures = new Map<string, { count: number; until: number }>();
const pendingLogins = new Set<string>();

type Owner = {salt:string; password_hash:string; username:string; owner_name:string};
function owner(db:GymDatabase){
  return db.prepare('SELECT salt,password_hash,username,owner_name FROM owner_account WHERE id=1').get() as Owner|undefined;
}
export function ownerDisplayName(db:GymDatabase){return owner(db)?.owner_name??'Gym Owner';}

async function hashPassword(password:string){
  if (password.length < 12) throw new Error('Use a password with at least 12 characters.');
  if(password.length>1024)throw new Error('Password must be at most 1,024 characters.');
  const salt = randomBytes(16).toString('hex');
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return {salt, hash:hash.toString('hex')};
}

export async function setOwnerPassword(db: GymDatabase, password: string, identity?:{name:string;username:string;recovery:boolean}){
  if(owner(db))throw new Error('Owner account is already set up.');
  const name=identity?.name.trim()??'Gym Owner';
  const username=identity?.username.trim().toLowerCase()??'';
  if(identity&&(!name||name.length>80||!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)))throw new Error('Enter an owner name and a username of 3–32 letters, numbers, dots, underscores or hyphens.');
  const {salt,hash}=await hashPassword(password);
  return db.transaction(()=>{
    if(owner(db))throw new Error('Owner account is already set up.');
    db.prepare('INSERT INTO owner_account(id,salt,password_hash,owner_name,username) VALUES(1,?,?,?,?)').run(salt,hash,name,username);
    return identity?.recovery?replaceRecoveryCodes(db):undefined;
  })();
}

async function passwordMatches(row:Owner|undefined,password:string){
  if(!row||password.length>1024)return false;
  const candidate = (await scrypt(password, row.salt, 64)) as Buffer;
  const expected = Buffer.from(row.password_hash, 'hex');
  return expected.length === candidate.length && timingSafeEqual(expected, candidate);
}

export async function verifyOwnerPassword(db:GymDatabase,password:string,username?:string){
  const row=owner(db);
  const matches=await passwordMatches(row,password);
  return matches&&owner(db)?.salt===row?.salt&&(username===undefined||!row?.username||row.username===username.trim().toLowerCase());
}

function updatePassword(db:GymDatabase,previous:Owner,next:{salt:string;hash:string}){
  const result=db.prepare('UPDATE owner_account SET salt=?,password_hash=?,updated_at=CURRENT_TIMESTAMP WHERE id=1 AND salt=? AND password_hash=?')
    .run(next.salt,next.hash,previous.salt,previous.password_hash);
  if(result.changes!==1)throw new Error('The owner password changed. Try again.');
}

export async function changeOwnerPassword(db:GymDatabase,currentPassword:string,newPassword:string){
  const previous=owner(db);
  if(!previous||!(await passwordMatches(previous,currentPassword)))throw new Error('Current password is incorrect.');
  const next=await hashPassword(newPassword);
  updatePassword(db,previous,next);
  revokeOwnerSessions();
}

function digest(code:string){return createHash('sha256').update(code).digest('hex');}
function replaceRecoveryCodes(db:GymDatabase){
  const codes=Array.from({length:8},()=>randomBytes(16).toString('hex').match(/.{8}/g)!.join('-').toUpperCase());
  db.prepare('DELETE FROM owner_recovery').run();
  db.prepare('DELETE FROM owner_recovery_limit').run();
  const insert=db.prepare('INSERT INTO owner_recovery(digest) VALUES(?)');
  for(const code of codes)insert.run(digest(code.replaceAll('-','')));
  return codes;
}

export async function regenerateRecoveryCodes(db:GymDatabase,password:string){
  const previous=owner(db);
  if(!previous||!(await passwordMatches(previous,password)))throw new Error('Current password is incorrect.');
  return db.transaction(()=>{
    if(owner(db)?.salt!==previous.salt)throw new Error('The owner password changed. Try again.');
    return replaceRecoveryCodes(db);
  })();
}

export class RecoveryLimitError extends Error {}
function recoveryBlocked(db:GymDatabase,now:number){
  const state=db.prepare('SELECT blocked_until FROM owner_recovery_limit WHERE id=1').get() as {blocked_until:number}|undefined;
  if(state&&state.blocked_until>now)throw new RecoveryLimitError('Too many recovery attempts. Wait five minutes and try again.');
}

export async function recoverOwnerPassword(db:GymDatabase,code:string,password:string,now=Date.now()){
  recoveryBlocked(db,now);
  const previous=owner(db);
  const normalized=code.length<=64?code.replace(/[\s-]/g,'').toUpperCase():'';
  const verifier=digest(normalized);
  const find=db.prepare('SELECT 1 FROM owner_recovery WHERE digest=?');
  if(!previous||!/^[0-9A-F]{32}$/.test(normalized)||!find.get(verifier)){
    db.prepare(`INSERT INTO owner_recovery_limit(id,attempts,blocked_until) VALUES(1,1,0)
      ON CONFLICT(id) DO UPDATE SET blocked_until=CASE WHEN attempts>=4 THEN ? ELSE 0 END,
      attempts=CASE WHEN attempts>=4 THEN 0 ELSE attempts+1 END`).run(now+300_000);
    throw new Error('This recovery code is unavailable or has already been used.');
  }
  const next=await hashPassword(password);
  db.transaction(()=>{
    recoveryBlocked(db,now);
    if(db.prepare('DELETE FROM owner_recovery WHERE digest=?').run(verifier).changes!==1)throw new Error('This recovery code is unavailable or has already been used.');
    updatePassword(db,previous,next);
    db.prepare('DELETE FROM owner_recovery_limit').run();
  })();
  revokeOwnerSessions();
}

export function revokeOwnerSessions(){sessions.clear();}

export function createSession() {
  const token = randomBytes(32).toString('base64url');
  sessions.set(token, Date.now() + 12 * 60 * 60 * 1000);
  return token;
}
export function validSession(token?: string) {
  if (!token) return false;
  const expiry = sessions.get(token);
  if (!expiry || expiry <= Date.now()) { sessions.delete(token); return false; }
  return true;
}
export function deleteSession(token?: string) { if (token) sessions.delete(token); }
export class LoginLimitError extends Error {}

export async function authenticateOwner(db:GymDatabase,address:string,password:string,username:string,now=Date.now()){
  const previous=failures.get(address);
  if(previous&&previous.until>now)throw new LoginLimitError('Too many attempts. Wait one minute and try again.');
  if(pendingLogins.has(address))throw new LoginLimitError('A sign-in request is already being checked. Try again in a moment.');
  pendingLogins.add(address);
  try{
    if(await verifyOwnerPassword(db,password,username)){
      failures.delete(address);
      return true;
    }
    const count=(previous?.count??0)+1;
    failures.set(address,count>=5?{count:0,until:now+60_000}:{count,until:0});
    return false;
  }finally{
    pendingLogins.delete(address);
  }
}
