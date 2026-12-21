import {businessReport} from './reports.ts';
import {ledgerHistory,allocateAdvance,refundPayment,reverseAllocation,reverseRefund} from './ledger.ts';
import {freezeMembership} from './policies.ts';
import {createHash,randomUUID} from 'node:crypto';
import {workspaceTag} from '../shared/profile.mjs';
import {exportLabel} from '../shared/business.ts';
import express from 'express';
import path from 'node:path';
import { authenticateOwner, changeOwnerPassword, createSession, deleteSession, LoginLimitError, setOwnerPassword, validSession } from './auth.ts';
import { openDatabase } from './db.ts';
import { createMember, listMembers, setArchived, updateMember, type MemberInput } from './members.ts';
import { createPlan, createSubscription, dashboardNumbers, listAllSubscriptions, listAttendance, listMemberCharges, listOpenCharges, listPayments, listPlans, listSubscriptions, recordCheckin, recordPayment, renewSubscription, reversePayment, setSubscriptionState, updatePlan, type PaymentInput, type PlanInput, type SubscriptionInput } from './billing.ts';
import { backupDirectory, createBackup, listBackups, removeTemporaryBackup, resolveBackup, restoreBackup, startDailyBackupScheduler } from './backups.ts';
import fs from 'node:fs/promises';
import {readSettings,saveSettings} from './settings.ts';
import {listOffers,saveOffer,type OfferInput} from './offers.ts';
import {setPlanStatus} from './billing.ts';
import {MaintenanceGate} from './maintenance.ts';
import {freshSetup,saveSetupDraft,beginGuidedSetup,advanceSetup,finishSetup} from './onboarding.ts';
import {getMemberProfile} from './member-profile.ts';
import {ownerDisplayName,RecoveryLimitError,recoverOwnerPassword,regenerateRecoveryCodes,revokeOwnerSessions} from './auth.ts';

const app = express();
const db = openDatabase();
const cookieName = 'mm_owner_session';
app.disable('x-powered-by');
const maintenance=new MaintenanceGate();
app.use((req,res,next)=>{
  if(maintenance.busy&&!(req.method==='POST'&&req.path==='/api/logout')){
    return res.status(503).json({error:'A backup is being restored. Wait for completion before entering or changing records.'});
  }
  next();
});
async function restoreExclusively(file:string){
  return maintenance.run(async()=>{
    const safety=await restoreBackup(db,file,{requireOwner:true});
    revokeOwnerSessions();
    return safety;
  });
}
app.use((req,res,next)=>{
  if(process.env.GYMOS_ELECTRON==='1'){
    const host=req.headers.host??'';
    if(!/^127\.0\.0\.1:\d+$/.test(host)||req.headers.origin&&req.headers.origin!==`http://${host}`)return res.status(403).json({error:'This request is not from the local application.'});
  }
  next();
});
app.use(express.json({ limit: '400kb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

function tokenFrom(req: express.Request) {
  const raw = req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith(cookieName + '='));
  return raw?.slice(cookieName.length + 1);
}
function requireOwner(req: express.Request, res: express.Response, next: express.NextFunction) {
  res.setHeader('Cache-Control','no-store');
  if (!validSession(tokenFrom(req))) return res.status(401).json({ error: 'Please sign in to continue.' });
  next();
}
function asyncRoute(fn: (req: express.Request, res: express.Response) => unknown | Promise<unknown>) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => Promise.resolve(fn(req, res)).catch(next);
}

app.get('/api/status', (_req, res) => {
  res.json({ setupRequired: !db.prepare('SELECT 1 FROM owner_account WHERE id=1').get(),settingsSchema:6,version:process.env.GYMOS_APP_VERSION||'development',workspaceTag:createHash('sha256').update(workspaceTag(db.name)).digest('hex') });
});
app.post('/api/setup', asyncRoute(async (req, res) => {
  if (db.prepare('SELECT 1 FROM owner_account WHERE id=1').get()) return res.status(409).json({ error: 'Owner account is already set up.' });
  const password=String(req.body?.password??'');
  const named=req.body?.username!==undefined||req.body?.ownerName!==undefined;
  if(named&&req.body?.confirm!==password)return res.status(400).json({error:'The two passwords do not match.'});
  const recoveryCodes=await setOwnerPassword(db,password,named?{name:String(req.body.ownerName??''),username:String(req.body.username??''),recovery:true}:undefined);
  if(req.body?.guided===true)beginGuidedSetup(db);
  const token = createSession();
  res.setHeader('Set-Cookie', `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`);
  res.setHeader('Cache-Control','no-store');
  res.status(201).json({ signedIn: true,recoveryCodes });
}));
app.post('/api/login', asyncRoute(async (req, res) => {
  res.setHeader('Cache-Control','no-store');
  const address = req.socket.remoteAddress ?? 'local';
  try{
    if(!await authenticateOwner(db,address,String(req.body?.password??''),String(req.body?.username??''))){
      return res.status(401).json({error:'Password not recognized.'});
    }
  }catch(error){
    if(error instanceof LoginLimitError)return res.status(429).json({error:error.message});
    throw error;
  }
  const token = createSession();
  res.setHeader('Set-Cookie', `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`);
  res.json({ signedIn: true });
}));
app.post('/api/logout', (req, res) => {
  deleteSession(tokenFrom(req));
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  res.json({ signedIn: false });
});
app.get('/api/me', requireOwner, (_req, res) => res.json({ signedIn: true, owner: ownerDisplayName(db) }));
app.post('/api/recovery/reset',asyncRoute(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const password=String(req.body?.newPassword??'');
  if(req.body?.confirm!==password)return res.status(400).json({error:'The two passwords do not match.'});
  try{await recoverOwnerPassword(db,String(req.body?.code??''),password);}
  catch(error){if(error instanceof RecoveryLimitError)return res.status(429).json({error:error.message});throw error;}
  res.setHeader('Set-Cookie',`${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  res.json({changed:true});
}));
app.get('/api/members', requireOwner, (req, res) => res.json(listMembers(db, req.query.archived === 'true')));
app.get('/api/members/:id/profile',requireOwner,(req,res)=>{try{res.json(getMemberProfile(db,Number(req.params.id)));}catch(error){res.status(404).json({error:(error as Error).message});}});
app.post('/api/members', requireOwner, (req, res) => {
  try { res.status(201).json(createMember(db, req.body as MemberInput)); }
  catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : 'Could not save member.' }); }
});
app.put('/api/members/:id', requireOwner, (req, res) => {
  try { res.json(updateMember(db, Number(req.params.id), req.body as MemberInput)); }
  catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : 'Could not update member.' }); }
});
app.post('/api/members/:id/archive', requireOwner, (req, res) => {
  try { setArchived(db, Number(req.params.id), true); res.json({ archived: true }); }
  catch (error) { res.status(404).json({ error: error instanceof Error ? error.message : 'Member not found.' }); }
});
app.post('/api/members/:id/restore', requireOwner, (req, res) => {
  try { setArchived(db, Number(req.params.id), false); res.json({ archived: false }); }
  catch (error) { res.status(error instanceof Error&&error.message==='Member not found.'?404:409).json({error:error instanceof Error?error.message:'Member could not be restored.'}); }
});
app.get('/api/reports',requireOwner,(req,res)=>{try{res.json(businessReport(db,{start:req.query.start as string,end:req.query.end as string,group:req.query.group as string,archive:req.query.archive as string,memberId:req.query.memberId?Number(req.query.memberId):undefined}));}catch(error){res.status(400).json({error:(error as Error).message});}});
app.get('/api/ledger',requireOwner,(req,res)=>res.json(ledgerHistory(db,req.query.memberId?Number(req.query.memberId):undefined)));
for(const [url,run] of [['/api/ledger/allocate',allocateAdvance],['/api/ledger/refund',refundPayment],['/api/ledger/correct-allocation',reverseAllocation],['/api/ledger/correct-refund',reverseRefund]] as const)app.post(url,requireOwner,(req,res)=>{try{res.status(201).json(run(db,req.body));}catch(error){res.status(400).json({error:(error as Error).message});}});
app.post('/api/subscriptions/:id/freeze',requireOwner,(req,res)=>{try{res.status(201).json(freezeMembership(db,Number(req.params.id),req.body));}catch(error){res.status(400).json({error:(error as Error).message});}});
app.get('/api/dashboard', requireOwner, (_req,res) => res.json(dashboardNumbers(db)));
app.get('/api/plans', requireOwner, (_req,res) => res.json(listPlans(db)));
app.post('/api/plans/:id/status',requireOwner,(req,res)=>{try{setPlanStatus(db,Number(req.params.id),req.body?.status);res.json({updated:true});}catch(error){res.status(400).json({error:(error as Error).message});}});
app.get('/api/offers',requireOwner,(_req,res)=>res.json(listOffers(db)));
app.post('/api/offers',requireOwner,(req,res)=>{try{res.status(201).json(saveOffer(db,req.body as OfferInput));}catch(error){res.status(400).json({error:(error as Error).message});}});
app.put('/api/offers/:id',requireOwner,(req,res)=>{try{res.json(saveOffer(db,req.body as OfferInput,Number(req.params.id)));}catch(error){res.status(400).json({error:(error as Error).message});}});
app.get('/api/subscriptions', requireOwner, (_req,res) => res.json(listAllSubscriptions(db)));
app.post('/api/plans', requireOwner, (req,res) => {
  try { res.status(201).json(createPlan(db,req.body as PlanInput)); }
  catch (error) { res.status(400).json({error:error instanceof Error?error.message:'Could not create plan.'}); }
});
app.put('/api/plans/:id', requireOwner, (req,res) => {
  try { res.json(updatePlan(db,Number(req.params.id),req.body as PlanInput)); }
  catch (error) { res.status(400).json({error:error instanceof Error?error.message:'Could not update plan.'}); }
});
app.post('/api/members/:id/subscriptions', requireOwner, (req,res) => {
  try { res.status(201).json(createSubscription(db,{...(req.body as Omit<SubscriptionInput,'memberId'>),memberId:Number(req.params.id)})); }
  catch (error) { res.status(400).json({error:error instanceof Error?error.message:'Could not assign subscription.'}); }
});
app.post('/api/members/:id/renew', requireOwner, (req,res) => {
  try { if(!req.body?.requestKey)throw new Error('Reopen the renewal form to identify this request.');res.status(201).json(renewSubscription(db,Number(req.params.id),Number(req.body?.planId),req.body?.billingDueDate,req.body)); }
  catch (error) { res.status(400).json({error:error instanceof Error?error.message:'Could not renew membership.'}); }
});
app.get('/api/members/:id/subscriptions', requireOwner, (req,res) => res.json(listSubscriptions(db,Number(req.params.id))));
app.get('/api/members/:id/charges', requireOwner, (req,res) => res.json(listMemberCharges(db,Number(req.params.id))));
app.post('/api/subscriptions/:id/state', requireOwner, (req,res) => {
  try { const state=req.body?.state; if(!['active','paused','cancelled'].includes(state)) throw new Error('Choose a valid membership state.'); setSubscriptionState(db,Number(req.params.id),state); res.json({updated:true}); }
  catch (error) { res.status(400).json({error:error instanceof Error?error.message:'Could not update membership.'}); }
});
app.get('/api/payments', requireOwner, (_req,res) => res.json(listPayments(db)));
app.post('/api/payments', requireOwner, (req,res) => {
  try { res.status(201).json(recordPayment(db,req.body as PaymentInput)); }
  catch (error) { res.status(400).json({error:error instanceof Error?error.message:'Could not record payment.'}); }
});
app.post('/api/payments/:id/reverse', requireOwner, (req,res) => {
  try { reversePayment(db,Number(req.params.id),String(req.body?.reason??'')); res.json({reversed:true}); }
  catch (error) { res.status(400).json({error:error instanceof Error?error.message:'Could not reverse payment.'}); }
});
app.get('/api/charges/open', requireOwner, (_req,res) => res.json(listOpenCharges(db)));
app.get('/api/attendance', requireOwner, (req,res) => {try{res.json(listAttendance(db,typeof req.query.date==='string'?req.query.date:undefined,typeof req.query.month==='string'?req.query.month:undefined));}catch(error){res.status(400).json({error:(error as Error).message});}});
app.post('/api/attendance', requireOwner, (req,res) => {
  try { res.status(201).json(recordCheckin(db,Number(req.body?.memberId),req.body?.visitDate)); }
  catch(error) { res.status(400).json({error:error instanceof Error?error.message:'Could not check in member.'}); }
});
app.get('/api/setup/draft',(_req,res)=>{try{res.setHeader('Cache-Control','no-store');res.json(freshSetup(db));}catch(error){res.status(409).json({error:(error as Error).message});}});
app.put('/api/setup/draft',(req,res)=>{try{res.json(saveSetupDraft(db,req.body??{}));}catch(error){res.status(400).json({error:(error as Error).message});}});
app.put('/api/onboarding',requireOwner,(req,res)=>{try{res.json(advanceSetup(db,req.body??{}));}catch(error){res.status(400).json({error:(error as Error).message});}});
app.post('/api/onboarding/finish',requireOwner,asyncRoute(async(req,res)=>{
  const result=await maintenance.run(()=>finishSetup(db,req.body?.backupAcknowledged));
  res.json({settings:result.settings,filename:path.basename(result.backup)});
}));
app.get('/api/branding',(_req,res)=>{const {gym_name,tagline,theme_preset,accent_color,logo_data_url,currency,timezone}=readSettings(db);res.setHeader('Cache-Control','no-store');res.json({gym_name,tagline,theme_preset,accent_color,logo_data_url,currency,timezone});});
app.get('/api/settings',requireOwner,(_req,res)=>res.json({...readSettings(db),dataDirectory:path.dirname(db.name)}));
app.put('/api/settings',requireOwner,(req,res)=>{try{res.json({...saveSettings(db,req.body??{}),dataDirectory:path.dirname(db.name)});}catch(error){res.status(400).json({error:(error as Error).message});}});
app.post('/api/settings/password', requireOwner, asyncRoute(async (req,res) => {
  if(req.body?.confirm!==undefined&&req.body.confirm!==req.body.newPassword)return res.status(400).json({error:'The two passwords do not match.'});
  await changeOwnerPassword(db,String(req.body?.currentPassword??''),String(req.body?.newPassword??''));
  res.setHeader('Set-Cookie',`${cookieName}=${createSession()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`);
  res.json({changed:true});
}));
app.post('/api/settings/recovery-codes',requireOwner,asyncRoute(async(req,res)=>{
  const recoveryCodes=await regenerateRecoveryCodes(db,String(req.body?.currentPassword??''));
  res.setHeader('Cache-Control','no-store');
  res.json({recoveryCodes});
}));
app.post('/api/stop', requireOwner, (_req,res) => {
  res.json({stopping:true});
  res.once('finish',()=>setTimeout(async()=>{
    try { await closeDatabase(); }
    finally { if(process.env.GYMOS_ELECTRON_MAIN==='1')process.emit('gymos:shutdown' as NodeJS.Signals);else process.exit(0); }
  },200));
});
app.post('/api/electron-shutdown', (req,res) => {
  const supplied=String(req.headers['x-gymos-shutdown-token']??'');
  const expected=process.env.GYMOS_SHUTDOWN_TOKEN??'';
  if(process.env.GYMOS_ELECTRON!=='1'||!expected||supplied!==expected)return res.sendStatus(404);
  res.json({stopping:true});
  res.once('finish',()=>setTimeout(async()=>{try{await closeDatabase();}finally{process.exit(0);}},100));
});
app.get('/api/backups', requireOwner, (_req,res) => res.json(listBackups()));
app.post('/api/backups', requireOwner, asyncRoute(async (_req,res) => {
  const file=await createBackup(db,'manual');res.status(201).json({filename:path.basename(file),backups:listBackups()});
}));
app.get('/api/backups/:filename/download', requireOwner, (req,res) => {
  try { const file=resolveBackup(String(req.params.filename)); res.download(path.basename(file), exportLabel(readSettings(db).gym_name)+'-'+path.basename(file), {root:backupDirectory(),dotfiles:'deny'}); }
  catch(error) { res.status(404).json({error:error instanceof Error?error.message:'Backup file not found.'}); }
});
app.post('/api/backups/restore', requireOwner, asyncRoute(async (req,res) => {
  const file=resolveBackup(String(req.body?.filename??''));
  const safety=await restoreExclusively(file);
  res.clearCookie(cookieName,{httpOnly:true,sameSite:'strict',path:'/'});
  res.json({restored:true,safetyBackup:path.basename(safety)});
}));
app.post('/api/backups/restore-upload', requireOwner, express.raw({type:'application/octet-stream',limit:'200mb'}), asyncRoute(async (req,res) => {
  if(!Buffer.isBuffer(req.body)||req.body.length<100)throw new Error('Select a valid SQLite backup file.');
  const directory=backupDirectory();await fs.mkdir(directory,{recursive:true});
  const temporary=path.join(directory,`.upload-${randomUUID()}.sqlite`);
  let safety:string;
  try {
    await fs.writeFile(temporary,req.body,{flag:'wx'});
    if(!validSession(tokenFrom(req)))return res.status(401).json({error:'Please sign in to continue.'});
    safety=await restoreExclusively(temporary);
  }
  finally {
    await removeTemporaryBackup(temporary);
  }
  res.clearCookie(cookieName,{httpOnly:true,sameSite:'strict',path:'/'});
  res.json({restored:true,safetyBackup:path.basename(safety)});
}));

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  const status=(error as {status?:number})?.status;
  if(status===413)return res.status(413).json({error:'The selected file is too large. Choose a supported logo or backup file.'});
  const expected=error instanceof Error&&!('code' in error)&&error.name!=='SyntaxError';
  res.status(expected?400:500).json({ error:expected?error.message:'The local app could not complete that request. Your saved records have not been reset.' });
});

if (process.env.NODE_ENV === 'production') {
  const frontend = process.env.GYMOS_DIST_DIR ?? path.resolve(process.cwd(), 'dist');
  app.use(express.static(frontend));
  app.get(/.*/, (_req, res) => res.sendFile(path.join(frontend, 'index.html')));
}

if(process.env.GYMOS_ELECTRON_MAIN==='1')process.on('gymos:shutdown' as NodeJS.Signals,()=>{
  try { if(db.open){db.pragma('wal_checkpoint(TRUNCATE)');db.close();} } catch {}
});
if(process.env.GYMOS_ELECTRON==='1')process.on('SIGTERM',async()=>{
  try { await closeDatabase(); } finally { process.exit(0); }
});

const port = Number(process.env.API_PORT ?? 4317);
const stopBackups=startDailyBackupScheduler(db);
async function closeDatabase(){await stopBackups();if(db.open){db.pragma('wal_checkpoint(TRUNCATE)');db.close();}}
const server=app.listen(port, '127.0.0.1', () => {
  const address=server.address();
  if(address&&typeof address!=='string')console.log(process.env.GYMOS_ELECTRON==='1'?`GYMOS_READY ${JSON.stringify({port:address.port})}`:`GymOS Manager API listening at http://127.0.0.1:${address.port}`);
});
