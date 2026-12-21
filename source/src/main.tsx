import {BackupPicker} from './BackupControls.tsx';
import {BusinessReports,MembershipPolicies,LedgerTools} from './Checkpoint3.tsx';
import './checkpoint3.css';
import {selectedPaymentCharge} from '../shared/subscription-form.ts';
import {periodStatus} from '../shared/member-status.ts';
import {MemberProfilePage} from './MemberProfilePage.tsx';
import {memberMatches,type MemberSummary} from '../shared/member-status.ts';
import './member-profile.css';
import {ReminderDialog,type ReminderDraft} from './ReminderDialog.tsx';
import {memberReminder,requireReminderRecipient,type MemberReminder} from '../shared/member-reminders.ts';
import type {MemberProfile} from '../shared/member-profile.ts';
import {AttendancePage} from './AttendancePage.tsx';
import {PlanModal,SubscriptionModal} from './MembershipForms.tsx';
import {OffersPage} from './OffersPage.tsx';
import {durationLabel,type CatalogPlan,type Offer} from '../shared/membership.ts';
import {version as appVersion} from '../package.json';
import {ReceiptDialog} from './Receipt.tsx';
import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import './features.css';
import './polish.css';
import './themes.css';
import {OperatingSettings} from './OperatingSettings.tsx';
import {ThemeSettings} from './ThemeSettings.tsx';
import {SetupWizard} from './SetupWizard.tsx';
import {PasswordField,RecoveryForm,SecuritySettings} from './OwnerSecurity.tsx';
import './owner-security.css';
import './founder-polish.css';
import {BrandProvider,useBrand,useMoney,GymLogo} from './branding.tsx';
import {BusinessSettingsForm} from './BusinessSettingsForm.tsx';
import {businessDate,formatBusinessDate,formatBusinessMoney,reminderText,exportLabel,type BusinessSettings} from '../shared/business.ts';
import { parseRupees } from '../shared/money.ts';
import { formatPhone } from '../shared/phone.mjs';
import { Icon, PhoneField, MoneyInput, useModalAccessibility, useConfirmation } from './ui.tsx';
type Member = MemberSummary;
type Plan = CatalogPlan;
type Subscription = {
    id: number;
    member_id: number;
    full_name: string;
    member_code: string;
    plan_name: string;
    start_date: string;
    expiry_date: string;
    billing_due_date: string;
    fee_paise: number;
    discount_paise: number;
    archived_at:string|null;state: string; joining_fee_paise:number; discount_details_json:string;
    charge_id: number | null;
    charged_paise: number | null;
    paid_paise: number | null;
    balance_paise: number | null;
};
type Charge = { archived_at?:string|null;phone:string; whatsapp_consent:number; plan_name:string;
    charge_id: number;
    member_id: number;
    description: string;
    due_date: string;
    amount_paise: number;
    balance_paise: number;
    full_name: string;
    member_code: string;
};
type Payment = { phone?:string;
    id: number;
    member_id: number;
    payment_date: string;
    amount_paise: number;
    method: string;
    transaction_ref: string;
    full_name: string;
    member_code: string;
    description: string;
    reversed_at: string | null;
};
type Dashboard = {
    today: string;
    totalMembers: number;allRegisteredMembers:number;archivedMembers:number;
    newMembersMonth: number;
    activeMembers: number;
    expiredMembers: number;
    attendanceToday: number;
    inactiveMembers: number;
    collectedToday: number;
    collectedMonth: number;
    outstanding: number;
    overdueMembers: number;
    expiringSoon: number;
    dueToday: number;
    dueRows: Array<{ archived_at?:string|null;
        id: number;
        member_code: string;
        full_name: string;
        phone: string;
        plan_name: string;
        charge_id: number;
        due_date: string;
        balance_paise: number;
        whatsapp_consent: number;
    }>;
    recentPayments: Array<{
        id: number;
        payment_date: string;
        amount_paise: number;
        method: string;
        full_name: string;
        member_code: string;
        description: string;
    }>;
    recentCheckins: Array<{
        checkin_at: string;
        visit_date: string;
        full_name: string;
        member_code: string;
    }>;
};
type GymSettings=BusinessSettings & {dataDirectory:string};
type BackupFile = {
    filename: string;
    sizeBytes: number;
    createdAt: string;
};
type Status = {
    setupRequired: boolean;settingsSchema?:number;
};

const paise = (value: FormDataEntryValue|null) => parseRupees(String(value??''));

async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
    const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok)
        throw new Error(body.error || 'The local app could not complete that request.');
    return body as T;
}
function App() {const {brand,setBrand}=useBrand();const money=useMoney();
    const [setup, setSetup] = useState<boolean | null>(null);
    const [compatible,setCompatible]=useState(true);
    const [signedIn, setSignedIn] = useState(false);
    const [page, setPage] = useState('Dashboard');
    const [reminderDraft,setReminderDraft]=useState<ReminderDraft|null>(null);
    const [members, setMembers] = useState<Member[]>([]);
    const [archivedMembers,setArchivedMembers]=useState<Member[]>([]);
    const {ask,dialog:confirmationDialog}=useConfirmation();

    const [plans, setPlans] = useState<Plan[]>([]);
    const [offers,setOffers]=useState<Offer[]>([]);
    const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
    const [dashboard, setDashboard] = useState<Dashboard | null>(null);
    const [charges, setCharges] = useState<Charge[]>([]);
    const [payments, setPayments] = useState<Payment[]>([]);
    const [attendance, setAttendance] = useState<Array<{
        id: number;
        member_id: number;
        visit_date: string;
        checkin_at: string;
        full_name: string;
        member_code: string;
    }>>([]);
    const [gymSettings, setGymSettings] = useState<GymSettings | null>(null);
    const [backupFiles, setBackupFiles] = useState<BackupFile[]>([]);
    const [backupBusy,setBackupBusy]=useState(false);
    const [restoredNotice,setRestoredNotice]=useState('');
    const [registerScope,setRegisterScope]=useState('Current register');
    const [paymentFilter,setPaymentFilter]=useState('Any payment status');
    const [profileId,setProfileId]=useState<number|null>(null);
    const [profileRevision,setProfileRevision]=useState(0);
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState('All statuses');
    const [modal, setModal] = useState<Member | 'new' | 'plan' | 'subscription' | 'payment' | 'checkin' | null>(null);
    const [targetMember, setTargetMember] = useState<number | undefined>();
    const [targetCharge,setTargetCharge]=useState<number|undefined>();
    const [editPlan, setEditPlan] = useState<Plan | undefined>();
    const [receiptPayment,setReceiptPayment]=useState<Payment|null>(null);
    const [reversalPayment, setReversalPayment] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');
    useModalAccessibility(!!modal || reversalPayment!==null || !!receiptPayment||!!reminderDraft,()=>{if(!busy){setModal(null);setReversalPayment(null);setReceiptPayment(null);setReminderDraft(null);setError('');}});
    const refreshStatus = async () => {
        const result = await api<Status>('/api/status');
        setSetup(result.setupRequired);setCompatible(result.settingsSchema===6);
        if (!result.setupRequired) {
            try {
                await api('/api/me');
                setSignedIn(true);
            }
            catch {
                setSignedIn(false);
            }
        }
    };
    const loadMembers = async () => {const [active,archivedRows]=await Promise.all([api<Member[]>('/api/members'),api<Member[]>('/api/members?archived=true')]);setMembers(active);setArchivedMembers(archivedRows);};
    const loadBusiness = async () => { const [d, p, c, t, a, s, h, o] = await Promise.all([api<Dashboard>('/api/dashboard'), api<Plan[]>('/api/plans'), api<Charge[]>('/api/charges/open'), api<Payment[]>('/api/payments'), api<Array<{
            id: number;
            member_id: number;
            visit_date: string;
            checkin_at: string;
            full_name: string;
            member_code: string;
        }>>('/api/attendance'), api<GymSettings>('/api/settings'), api<Subscription[]>('/api/subscriptions'),api<Offer[]>('/api/offers')]); setDashboard(d); setPlans(p); setCharges(c); setPayments(t); setAttendance(a); setGymSettings(s);setBrand(s); setSubscriptions(h);setOffers(o);setProfileRevision(v=>v+1); };
    const loadSettings = async () => { const [s, b] = await Promise.all([api<GymSettings>('/api/settings'), api<BackupFile[]>('/api/backups')]); setGymSettings(s); setBackupFiles(b); };
    useEffect(() => { refreshStatus().catch(e => setError(e.message)); }, []);
    useEffect(() => { if (signedIn)
        Promise.all([loadMembers(), loadBusiness()]).catch(e => setError(e.message)); }, [signedIn]);
    useEffect(() => { if (signedIn && page === 'Settings')
        loadSettings().catch(e => setError(e.message)); }, [signedIn, page]);
    useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),9000);return()=>clearTimeout(timer);},[notice]);
    useEffect(()=>{window.scrollTo({top:0,left:0});},[page,profileId]);
    const today=dashboard?.today??businessDate(brand.timezone);
    const filtered=useMemo(()=>{const rows=registerScope==='Archived'?archivedMembers:registerScope==='All records'?[...members,...archivedMembers]:members;return rows.filter(m=>memberMatches(m,query,status,paymentFilter,today));},[members,archivedMembers,registerScope,query,status,paymentFilter,today]);
    const paymentViews=['Paid','Partially paid','Unpaid'] as const;
    const paymentCounts=paymentViews.map(payment=>members.filter(member=>memberMatches(member,'','All statuses',payment)).length);
    function openMemberRegister(membership='All statuses',payment='Any payment status',scope='Current register'){
        setProfileId(null);setQuery('');setStatus(membership);setPaymentFilter(payment);setRegisterScope(scope);setPage('Members');
    }
    function openMemberProfile(id:number){setProfileId(id);setPage('Members');setError('');}
    async function submitAuth(form: FormData) {
        setBusy(true);
        setError('');
        try {
            await api(setup ? '/api/setup' : '/api/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(form)) });
            setSignedIn(true);
            setRestoredNotice('');
            setNotice(setup ? 'Owner account created on this laptop.' : 'Welcome back.');
        }
        catch (e) {
            setError((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    async function submitMember(form: FormData) {
        setBusy(true);
        setError('');
        const payload = { fullName: String(form.get('fullName')), phone: String(form.get('phone')), email: String(form.get('email')), joinedDate: String(form.get('joinedDate')), notes: String(form.get('notes')), whatsappConsent: form.get('whatsappConsent') === 'on' };
        try {
            const isNew = modal === 'new';
            const saved=await api<{id:number}>(isNew ? '/api/members' : `/api/members/${(modal as Member).id}`, { method: isNew ? 'POST' : 'PUT', body: JSON.stringify(payload) });
            setModal(null);
            await Promise.all([loadMembers(), loadBusiness()]);
            if(isNew)openMemberProfile(saved.id);setNotice(isNew?'Member registered. Assign a plan when ready; no payment has been recorded.':'Member profile updated.');
        }
        catch (e) {
            setError((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    async function archiveMember(m: Member) {
        if (!await ask({title:m.archived_at?'Restore member':'Archive member',message:`${m.archived_at?'Restore':'Archive'} ${m.full_name}? All payment and attendance history will be retained.`,confirmLabel:m.archived_at?'Restore member':'Archive member'}))
            return;
        try {
            await api(`/api/members/${m.id}/${m.archived_at ? 'restore' : 'archive'}`, { method: 'POST' });
            await Promise.all([loadMembers(),loadBusiness()]);
            setNotice(m.archived_at ? 'Member restored.' : 'Member archived.');
        }
        catch (e) {
            setError((e as Error).message);
        }
    }
    async function submitPlan(form: FormData) { setBusy(true); setError(''); try {
        const body = JSON.stringify({ name: String(form.get('name')), durationUnit:String(form.get('durationUnit')),durationValue:Number(form.get('durationValue')),joiningFeePaise:paise(form.get('joiningFee')), feePaise: paise(form.get('fee')), description: String(form.get('description') || '') });
        await api(editPlan ? `/api/plans/${editPlan.id}` : '/api/plans', { method: editPlan ? 'PUT' : 'POST', body });
        setModal(null);
        setEditPlan(undefined);
        await loadBusiness();
        setNotice('Membership plan saved.');
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    async function changePlanStatus(plan:Plan,status:'active'|'inactive'|'archived') {
      if(!await ask({title:status==='archived'?'Archive plan':'Change plan availability',message:'Existing subscriptions, charges and payments will remain unchanged. '+(status==='active'?'This plan will be available for new assignments.':'This plan will no longer be available for new assignments.'),confirmLabel:'Confirm change'}))return;
      try{await api('/api/plans/'+plan.id+'/status',{method:'POST',body:JSON.stringify({status})});await loadBusiness();setNotice('Plan availability updated.');}catch(e){setError((e as Error).message);}
    }
    async function changeSubscriptionState(id:number,state:'active'|'paused'|'cancelled') {
      if(!await ask({title:state==='active'?'Resume membership':state==='paused'?'Pause membership':'Cancel membership',message:'A status-only pause keeps dates unchanged. Resuming an approved freeze may extend expiry under its saved rules, capped at the approved duration. Charges and payment history stay unchanged; no refund is issued.',confirmLabel:'Confirm status',danger:state==='cancelled'}))return;
      try{await api('/api/subscriptions/'+id+'/state',{method:'POST',body:JSON.stringify({state})});await Promise.all([loadBusiness(),loadMembers()]);setNotice('Membership status updated.');}catch(e){setError((e as Error).message);}
    }
    async function submitSubscription(form: FormData) { if (!targetMember)
        return; setBusy(true); setError(''); try { const selected = String(form.get('planId') || ''); const body = { expectedPayablePaise:Number(form.get('expectedPayablePaise')),catalogDurationUnit:selected==='custom'?undefined:String(form.get('catalogDurationUnit')),catalogDurationValue:selected==='custom'?undefined:Number(form.get('catalogDurationValue')),dateOverrideReason:String(form.get('dateOverrideReason')||''),requestKey:String(form.get('requestKey')),planId: selected === 'custom' ? undefined : Number(selected), planName: selected === 'custom' ? String(form.get('customName')) : undefined, startDate: String(form.get('startDate')), expiryDate: String(form.get('expiryDate')), billingDueDate: String(form.get('billingDueDate')), feePaise: paise(form.get('fee')), discountPaise: paise(form.get('discount') || '0'),discountReason:String(form.get('discountReason')||''),includeJoiningFee:form.get('includeJoiningFee')==='on',offerIds:form.getAll('offerId').map(Number),eligibilityConfirmed:form.get('eligibilityConfirmed')==='on' };
        await api(`/api/members/${targetMember}/subscriptions`, { method: 'POST', body: JSON.stringify(body) });
        setModal(null);
        await Promise.all([loadMembers(), loadBusiness()]);
        setNotice('Subscription and charge created.');
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    async function submitPayment(form: FormData) { const chargeId = Number(form.get('chargeId')); const charge = charges.find(c => c.charge_id === chargeId); if (!charge)
        return; setBusy(true); setError(''); try {
        await api('/api/payments', { method: 'POST', body: JSON.stringify({ memberId: charge.member_id, chargeId, amountPaise: paise(form.get('amount')), requestKey:String(form.get('requestKey')), method: String(form.get('method')), paymentDate: String(form.get('paymentDate')), transactionRef: String(form.get('transactionRef') || ''), note: String(form.get('note') || '') }) });
        setModal(null);
        await Promise.all([loadMembers(), loadBusiness()]);
        setNotice('Payment saved to the local ledger.');
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    async function checkin(memberId: number) { try {
        await api('/api/attendance', { method: 'POST', body: JSON.stringify({ memberId }) });
        await Promise.all([loadMembers(), loadBusiness()]);
        setNotice('Attendance recorded.');
    }
    catch (e) {
        setError((e as Error).message);
    } }
    async function sendReminder(row: Dashboard['dueRows'][number]) {
        try{
            const [settings,charges]=await Promise.all([api<GymSettings>('/api/settings'),api<Charge[]>('/api/charges/open')]);
            const charge=charges.find(item=>item.charge_id===row.charge_id);
            if(!charge)throw new Error('This charge is no longer outstanding.');
            const phone=requireReminderRecipient(settings,charge);
            setError('');
            setReminderDraft({phone,text:reminderText(settings,charge),name:charge.full_name});
        }catch(error){setError((error as Error).message);}
    }
    async function prepareMemberReminder(memberId:number,request:MemberReminder){
        try{
            const [settings,profile]=await Promise.all([api<GymSettings>('/api/settings'),api<MemberProfile>('/api/members/'+memberId+'/profile')]);
            setReminderDraft(memberReminder(settings,profile,request));
            setError('');
        }catch(error){setError((error as Error).message);}
    }
    function reverse(id: number) { setError(''); setReversalPayment(id); }
    async function submitReversal(form: FormData) { if (reversalPayment === null)
        return; const reason = String(form.get('reason') || '').trim(); if (!reason) {
        setError('Enter the reason for this correction.');
        return;
    } setBusy(true); try {
        await api('/api/payments/' + reversalPayment + '/reverse', { method: 'POST', body: JSON.stringify({ reason }) });
        setReversalPayment(null);
        await Promise.all([loadMembers(), loadBusiness()]);
        setNotice('Payment reversed; the original remains in the audit history.');
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    async function saveSettings(form: FormData) { setError('');setNotice('');try {
        const value = await api<GymSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(Object.fromEntries(form.entries())) });
        setGymSettings(value);setBrand(value);
        setNotice('Gym settings saved locally.');
    }
    catch (e) {
        setError((e as Error).message);throw e;
    } }
    async function createManualBackup() { setBackupBusy(true);setError('');try {
        const result = await api<{
            filename: string;
            backups: BackupFile[];
        }>('/api/backups', { method: 'POST' });
        setBackupFiles(result.backups);
        const a = document.createElement('a');
        a.href = `/api/backups/${encodeURIComponent(result.filename)}/download`;
        a.download=exportLabel(brand.gym_name)+'-'+result.filename;
        a.click();
        setNotice('Backup saved locally. Download requested; check your Downloads folder.');
    }
    catch (e) {
        setError((e as Error).message);
    } finally {setBackupBusy(false);} }
    async function restoreBackup(source: File | string) {
        const uploaded = typeof source !== 'string';
        const name = uploaded ? source.name : source;
        if (!await ask({
            title:'Replace this workspace with a backup?',
            message:`Restore ${name}? GymOS saves a safety copy of current records first. After restoring, sign in with the owner credentials from the backup.`,
            confirmLabel:'Restore and sign out',danger:true,
        })) return;
        setBackupBusy(true);setError('');
        try {
            if (uploaded) {
                const response = await fetch('/api/backups/restore-upload', {method:'POST',headers:{'Content-Type':'application/octet-stream'},body:source});
                const result = await response.json();
                if (!response.ok) throw new Error(result.error || 'Could not restore backup.');
            } else {
                await api('/api/backups/restore',{method:'POST',body:JSON.stringify({filename:source})});
            }
            setDashboard(null);setGymSettings(null);setProfileId(null);setPage('Dashboard');
            setSignedIn(false);setRestoredNotice('Backup restored. Sign in with the owner credentials from that backup.');
            void api<BusinessSettings>('/api/branding').then(setBrand).catch(()=>{});
        } catch (e) {
            setError((e as Error).message);
        } finally {setBackupBusy(false);}
    }
    async function stopApplication() { if (!await ask({title:'Close application',message:'Your committed records stay on this laptop. Open the shortcut to return.',confirmLabel:'Close application'}))
        return; try {
        if (window.gymos)
            await window.gymos.quit();
        else
            await api('/api/stop', { method: 'POST' });
        setNotice('App closed. Open the desktop shortcut when you are ready to return.');
    }
    catch (e) {
        setError((e as Error).message);
    } }
    function openSubscription(memberId?: number) { if (!memberId) {
        setError('Choose a member from the member register first.');
        return;
    } setTargetMember(memberId); setError(''); setModal('subscription'); }
    function openPayment(chargeId?: number) { const charge = chargeId ? charges.find(c => c.charge_id === chargeId) : undefined; setTargetMember(charge?.member_id);setTargetCharge(chargeId); setError(''); setModal('payment'); }
    async function logout() {
        try {
            await api('/api/logout', { method: 'POST' });
            setSignedIn(false);
            setPage('Dashboard');
            setError('');
        } catch {
            setError('GymOS could not sign you out. Try again, or close the application to end the session.');
        }
    }
    if (setup === null)
        return <div className="loading" role="status">{error?<><p>{error}</p><button className="button" onClick={()=>void refreshStatus().catch(e=>setError(e.message))}>Retry opening app</button></>:<><span className="spinner"/>Opening your local gym workspace…</>}</div>;
    if(setup&&!signedIn)return <SetupWizard key="fresh-setup" authenticated={false} onDone={async()=>{setSetup(false);setSignedIn(true);await refreshStatus();}}/>;
    if (!signedIn)
        return <AuthScreen setup={setup} error={error} busy={busy} onSubmit={submitAuth} restoredNotice={restoredNotice}/>;
    if(!compatible)return <div className="loading"><h1>Restart the older preview</h1><p>Your saved records are safe. Close this older preview, then double-click PREVIEW-WITH-TEST-DATA.bat to load the current application.</p><button className="button primary" onClick={stopApplication}>Close older preview safely</button>{confirmationDialog}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</div>;
    if(compatible&&gymSettings&&gymSettings.onboarding_step!=='complete')return <><SetupWizard key="owner-setup" authenticated initial={gymSettings} onDone={async()=>{await loadBusiness();}} onRestore={restoreBackup} restoreBusy={backupBusy} restoreError={error}/>{confirmationDialog}</>;
    if(!dashboard)return <div className="loading" role="status">{error?<><p>{error}</p><button className="button primary" onClick={()=>{setError('');void Promise.all([loadMembers(),loadBusiness()]).catch(e=>setError(e.message));}}>Retry opening records</button></>:<><span className="spinner"/>Loading your saved records…</>}</div>;
    const active = members.filter(m => !m.archived_at).length;
    const destinations = [
      ['Dashboard','dashboard'], ['Members','members'], ['Subscriptions','subscriptions'], ['Offers','subscriptions'],
      ['Payments','payments'], ['Attendance','attendance'], ['Reports','reports'], ['Settings','settings'],
    ] as const;
    const navigationLinks = destinations.map(([item,icon]) => <button key={item} className={page === item ? 'nav-item selected' : 'nav-item'} aria-current={page===item?'page':undefined} onClick={()=>{
      setPage(item);
      if(item==='Members')setProfileId(null);
      window.scrollTo(0,0);
    }}><span className="nav-icon" aria-hidden="true"><Icon name={icon}/></span>{item}</button>);
    return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><GymLogo/><div><b>{brand.gym_name}</b><small>{brand.tagline||'GymOS Manager'}</small></div></div>
      <div className="nav-caption">WORKSPACE</div>
      <nav aria-label="Workspace">{navigationLinks}</nav>
      <div className="sidebar-bottom"><div className="gym-card"><small>YOUR GYM</small><b>{brand.gym_name}</b><span>Local workspace · {brand.currency}</span></div><div className="owner"><div className="owner-avatar"><Icon name="members"/></div><div><b>Gym Owner</b><small>Single-owner access</small></div><button title="Sign out" onClick={logout}>↪</button></div><div className="local-note"><span /> LOCAL DATABASE · THIS LAPTOP</div></div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="breadcrumb">{brand.gym_name} <span>/</span> {page}</div><div className="top-actions"><span className="local-pill"><i /> LOCAL & PRIVATE</span><button className="button subtle narrow-sign-out" onClick={logout}>Sign out</button><button className="circle-button" title="Help" onClick={()=>void ask({title:'Using your gym workspace',message:'Add members in Members, assign or renew plans in Subscriptions, record received payments in Payments and mark visits in Attendance. WhatsApp reminders open a draft for you to send manually. Back up and restore records in Settings.',confirmLabel:'Got it'})}>?</button></div></header>
      {page === 'Dashboard' ? <>
        <div className="page-heading dashboard-heading signature-heading"><div className="signature-heading-copy"><div className="signature-gym"><GymLogo/><span>{brand.gym_name}</span></div><h1>Gym overview</h1><p>{formatBusinessDate(dashboard?.today??businessDate(brand.timezone))}</p></div><div className="dashboard-actions"><button className="button primary" onClick={() => { setPage('Members'); setModal('new'); }}>Add member</button><button className="button subtle" onClick={()=>openPayment()}>Record payment</button><button className="button subtle" onClick={()=>setPage('Attendance')}>Mark attendance</button></div></div>
        <section className="dashboard-summary" aria-label="Gym business summary">
          <button onClick={()=>setPage('Reports')}><span>Net collected this month</span><strong>{money(dashboard?.collectedMonth ?? 0)}</strong><small>{money(dashboard?.collectedToday??0)} net today · View reports</small></button>
          <button onClick={()=>setPage('Payments')}><span>Outstanding fees</span><strong>{money(dashboard?.outstanding ?? 0)}</strong><small>{dashboard?.dueToday??0} due today · {dashboard?.overdueMembers??0} overdue members</small></button>
          <button onClick={()=>setPage('Attendance')}><span>Attendance today</span><strong>{dashboard?.attendanceToday ?? 0}</strong><small>Member check-ins</small></button>
          <button onClick={()=>openMemberRegister('All statuses','Any payment status','All records')}><span>Registered members</span><strong>{dashboard?.allRegisteredMembers ?? active}</strong><small>{dashboard?.newMembersMonth ?? 0} new this month · {dashboard?.archivedMembers??0} archived</small></button>
        </section>
        <div className="daily-priorities">
        <section className="panel collection-views" aria-label="Member payment views">
          <div><h2>Member payments</h2><p>Open a register filtered by payment status</p></div>
          <div className="dashboard-actions">{paymentViews.map((payment,index)=><button key={payment} data-payment-status={payment} className="button subtle" onClick={()=>openMemberRegister('All statuses',payment)}>{payment} <strong>{paymentCounts[index]}</strong></button>)}</div>
        </section>
        <section className="dashboard-follow-up" aria-label="Membership follow-up"><h2>Membership follow-up</h2><div className="dashboard-actions"><button className="button" onClick={()=>openMemberRegister('Expiring in 7 days')}>Expiring in 7 days <strong>{dashboard?.expiringSoon??0}</strong></button><button className="button" onClick={()=>openMemberRegister('Expired')}>Expired memberships <strong>{dashboard?.expiredMembers??0}</strong></button></div></section>
        </div>
        <section className="panel due-panel"><div className="panel-heading"><div><div className="title-with-dot"><i className="amber-dot"/><h2>Pending payments</h2></div><p>{dashboard?.overdueMembers ?? 0} overdue · {dashboard?.dueToday ?? 0} due today · showing the first 10 open charges</p></div><button className="button subtle" onClick={() => setPage('Payments')}>All pending payments <span>→</span></button></div>{dashboard?.dueRows.length ? <DueTable rows={dashboard.dueRows} onPay={openPayment} onWhatsApp={sendReminder}/> : <div className="empty-state"><div className="empty-icon"><Icon name="payments"/></div><b>No outstanding charges</b><span>Assign a subscription to a member to create the first charge.</span><button className="button" onClick={() => setPage('Subscriptions')}>Manage subscriptions</button></div>}</section>
        <dl className="dashboard-member-context"><div><dt>Active memberships</dt><dd>{dashboard?.activeMembers??0}</dd></div><div><dt>No visit in 14+ days</dt><dd>{dashboard?.inactiveMembers??0}</dd></div></dl>
        <div className="secondary-grid"><section className="panel"><div className="panel-heading"><div><h2>Recent payments</h2><p>Latest confirmed ledger entries</p></div><button className="text-button" onClick={() => setPage('Payments')}>View ledger →</button></div><PaymentRows payments={dashboard?.recentPayments ?? []}/></section><section className="panel"><div className="panel-heading"><div><h2>Recent check-ins</h2><p>Latest attendance activity</p></div><button className="text-button" onClick={() => setPage('Attendance')}>Attendance →</button></div><CheckinRows rows={dashboard?.recentCheckins ?? []}/></section></div>
        <section className="panel quick-panel"><div className="panel-heading"><div><h2>Member register</h2><p>People registered with {brand.gym_name}</p></div><button className="text-button" onClick={() => setPage('Members')}>View members →</button></div>{members.slice(0, 4).length ? <MemberRows members={members.filter(m => !m.archived_at).slice(0, 4)} onEdit={m=>openMemberProfile(m.id)}/> : <p className="quiet">Your register is empty. Add your first member to get started.</p>}</section>
      </> : page === 'Members' ? <>{profileId!==null?<MemberProfilePage key={profileId} memberId={profileId} revision={profileRevision} onBack={()=>setProfileId(null)} onReminder={prepareMemberReminder} onEdit={m=>setModal(m)} onArchive={archiveMember} onSubscribe={openSubscription} onPay={openPayment} onReceipt={setReceiptPayment} onReverse={reverse} onCheckin={checkin} onState={changeSubscriptionState} onChanged={()=>{void Promise.all([loadBusiness(),loadMembers()]);}}/>:<>
        <div className="page-heading"><div><h1>{registerScope==='Archived'?'Archived members':'Member register'}</h1><p>{members.length} current records · {archivedMembers.length} archived · history and balances retained</p></div><button className="button primary" onClick={()=>setModal('new')}>＋ Add member</button></div>
        <div className="member-filters"><label className="search-box">Search members<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Name, phone, email or member ID"/></label><label>Register<select value={registerScope} onChange={e=>setRegisterScope(e.target.value)}>{['Current register','Archived','All records'].map(v=><option key={v}>{v}</option>)}</select></label><label>Membership status<select value={status} onChange={e=>setStatus(e.target.value)}>{['All statuses','Active','Expiring in 7 days','Scheduled','Expired','Paused','Cancelled','Completed','No membership'].map(v=><option key={v}>{v}</option>)}</select></label><label>Payment status<select value={paymentFilter} onChange={e=>setPaymentFilter(e.target.value)}>{['Any payment status','No fees assigned','No payment required','Unpaid','Partially paid','Paid','Overdue'].map(v=><option key={v}>{v}</option>)}</select></label><button className="button subtle" onClick={()=>{setQuery('');setStatus('All statuses');setPaymentFilter('Any payment status');setRegisterScope('Current register');}}>Clear filters</button></div>
        <section className="panel table-panel"><MemberTable members={filtered} onProfile={openMemberProfile} onEdit={m=>setModal(m)} onArchive={archiveMember} onSubscribe={openSubscription}/>{filtered.length===0&&<div className="empty-state compact"><b>No members match these filters</b><span>Clear a filter or search, or add a member.</span></div>}</section>
      </>}</> : page === 'Subscriptions' ? <SubscriptionsPage plans={plans} members={members.filter(m => !m.archived_at)} history={subscriptions} onPlanStatus={changePlanStatus} onState={changeSubscriptionState} onNewPlan={() => { setEditPlan(undefined); setModal('plan'); }} onEditPlan={p => { setEditPlan(p); setModal('plan'); }} onSubscribe={openSubscription}/> : page === 'Offers' ? <OffersPage plans={plans} onChanged={loadBusiness}/> : page === 'Payments' ? <><PaymentsPage collectedToday={dashboard?.collectedToday??0} collectedMonth={dashboard?.collectedMonth??0} charges={charges} payments={payments} onPay={openPayment} onReverse={reverse} onReminder={sendReminder} onReceipt={setReceiptPayment}/><LedgerTools members={[...members,...archivedMembers]} charges={charges} onChanged={async()=>{await Promise.all([loadBusiness(),loadMembers()]);}}/></> : page === 'Attendance' ? <AttendancePage allMembers={[...members,...archivedMembers]} inactive={dashboard?.inactiveMembers??0} members={members.filter(m => !m.archived_at)} rows={attendance} onCheckin={checkin}/> : page === 'Reports' ? <BusinessReports members={[...members,...archivedMembers]}/> : page === 'Settings' ? <SettingsPage settings={gymSettings} backups={backupFiles} onSave={saveSettings} onBackup={createManualBackup} onRestore={restoreBackup} backupBusy={backupBusy} onStop={stopApplication}/> : <ComingSoon page={page} onMembers={() => setPage('Members')}/>}
      {notice && <div className="toast" role="status">{notice}<button onClick={() => setNotice('')}>×</button></div>}
      {error && signedIn && <div className="error-toast" role="alert">{error}<button onClick={() => setError('')}>×</button></div>}
    </main>
    <nav className="mobile-nav" aria-label="Workspace">{navigationLinks}</nav>
    {modal === 'new' || (modal && typeof modal === 'object') ? <MemberModal member={modal === 'new' ? undefined : modal as Member} busy={busy} error={error} onClose={() => { setModal(null); setError(''); }} onSubmit={submitMember}/> : modal === 'plan' ? <PlanModal plan={editPlan} busy={busy} error={error} onClose={() => { setModal(null); setEditPlan(undefined); setError(''); }} onSubmit={submitPlan}/> : modal === 'subscription' ? <SubscriptionModal member={members.find(m => m.id === targetMember)} plans={plans} offers={offers} isRenewal={members.find(m=>m.id===targetMember)?.has_membership??false} busy={busy} error={error} onClose={() => { setModal(null); setError(''); }} onSubmit={submitSubscription}/> : modal === 'payment' ? <PaymentModal charges={charges} targetMember={targetMember} targetCharge={targetCharge} busy={busy} error={error} onClose={() => { setModal(null); setError(''); }} onSubmit={submitPayment}/> : null}
    {confirmationDialog}
    {reminderDraft&&<ReminderDialog draft={reminderDraft} onClose={()=>setReminderDraft(null)}/>}
    {receiptPayment&&<ReceiptDialog settings={brand} payment={receiptPayment} onClose={()=>setReceiptPayment(null)}/>}
    {reversalPayment !== null && <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="reverse-title"><header><h2 id="reverse-title">Correct a payment</h2><button aria-label="Close dialog" className="close" onClick={() => setReversalPayment(null)}>×</button></header><form onSubmit={e => { e.preventDefault(); void submitReversal(new FormData(e.currentTarget)); }}><label>Reason for correction<textarea name="reason" required autoFocus rows={3}/></label><p className="hint">The original payment and your reason will remain in the audit history.</p>{error && <div className="form-error" role="alert">{error}</div>}<footer><button className="button subtle" type="button" onClick={() => setReversalPayment(null)}>Cancel</button><button className="button primary" disabled={busy}>Confirm reversal</button></footer></form></section></div>}
  </div>;
}
function Stat({ label, value, note, icon }: {
    label: string;
    value: string;
    note: string;
    icon: string;
}) { return <article className="stat-card"><div className="stat-label">{label}<i><Icon name={icon}/></i></div><strong>{value}</strong><small>{note}</small></article>; }
function AuthScreen({ setup, error, busy, onSubmit, restoredNotice }: {
    setup: boolean;
    error: string;
    busy: boolean;
    onSubmit: (data: FormData) => void;
    restoredNotice: string;
}) {
    const {brand}=useBrand();
    const [recovering,setRecovering]=useState(false);
    const [recovered,setRecovered]=useState(false);
    return <main className="owner-entry owner-entry-split">
      <aside className="owner-entry-identity" aria-label="About GymOS Manager">
        <p className="entry-wordmark">GymOS<span>Manager</span></p>
        <div className="entry-track" aria-hidden="true"><i/><i/><i/><i/></div>
        <div className="entry-statement"><p>One app. Every gym.</p><span>Memberships, collections and attendance</span></div>
      </aside>
      <section className="owner-entry-panel">
      <header className="owner-entry-brand"><GymLogo/><div><strong>GymOS Manager</strong><span>{brand.gym_name}</span></div></header>
      <h1>{recovering?'Reset your password':setup?'Create your owner account':'Owner sign in'}</h1>
      {recovering?<RecoveryForm onCancel={()=>setRecovering(false)} onRecovered={()=>{setRecovering(false);setRecovered(true);}}/>:<>
        <p>Open your gym’s workspace on this laptop.</p>
        {recovered?<p role="status">Password reset. Sign in with your new password.</p>:restoredNotice&&<p role="status">{restoredNotice}</p>}
        <form onSubmit={e=>{e.preventDefault();setRecovered(false);onSubmit(new FormData(e.currentTarget));}}>
          {!setup&&<label>Username<input name="username" autoComplete="username" maxLength={32}/><small>Leave blank if your existing account uses only a password.</small></label>}
          <PasswordField label={setup?'Create password':'Password'} name="password" autoComplete={setup?'new-password':'current-password'} required/>
          {error&&<div className="form-error" role="alert">{error}</div>}
          <button className="button primary full" disabled={busy}>{busy?'Please wait…':setup?'Create owner account':'Sign in'}</button>
          {!setup&&<button type="button" className="button subtle full" disabled={busy} onClick={()=>setRecovering(true)}>Forgot password?</button>}
        </form>
      </>}
    </section></main>;
}
function MemberRows({ members, onEdit }: {
    members: Member[];
    onEdit: (m: Member) => void;
}) { return <div className="member-list">{members.map(m => <button key={m.id} className="member-row" onClick={() => onEdit(m)}><span className="member-avatar">{m.full_name.split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase()}</span><span className="member-name"><b>{m.full_name}</b><small>{m.member_code} · {formatPhone(m.phone)}</small></span><span className="member-date">Joined {formatBusinessDate(m.joined_date)}</span><span className="member-count">{m.attendance_count} visits</span><span className="row-arrow">→</span></button>)}</div>; }
function DueTable({ rows, onPay, onWhatsApp }: {
    rows: Dashboard['dueRows'];
    onPay: (chargeId: number) => void;
    onWhatsApp: (row: Dashboard['dueRows'][number]) => void;
}) {const money=useMoney(); return <div className="table-scroll"><table><thead><tr><th>Member</th><th>Plan</th><th>Due</th><th>Balance</th><th>Reminder</th><th>Quick action</th></tr></thead><tbody>{rows.map(r => <tr key={r.charge_id}><td><b>{r.full_name}{r.archived_at?' · Archived':''}</b><small className="subrow">{r.member_code} · {formatPhone(r.phone)}</small></td><td>{r.plan_name}</td><td>{formatBusinessDate(r.due_date)}</td><td className="due-value">{money(r.balance_paise)}</td><td>{r.whatsapp_consent ? 'Opted in' : 'No permission'}</td><td><div className="row-actions"><button disabled={!!r.archived_at} title={r.archived_at?'Restore this member before recording a payment':undefined} onClick={() => onPay(r.charge_id)}>Record payment</button><button disabled={!r.whatsapp_consent||!!r.archived_at} onClick={() => onWhatsApp(r)}>Send WhatsApp reminder</button></div></td></tr>)}</tbody></table></div>; }
function PaymentRows({ payments }: {
    payments: Dashboard['recentPayments'];
}) {const money=useMoney(); return payments.length ? <div className="mini-list">{payments.map(p => <div className="mini-row" key={p.id}><span className="mini-icon"><Icon name="payments"/></span><span><b>{p.full_name}</b><small>{p.description} · {formatBusinessDate(p.payment_date)}</small></span><strong>{money(p.amount_paise)}</strong></div>)}</div> : <div className="mini-empty">No payments recorded yet.</div>; }
function exportCsv(kind: 'members' | 'payments', rows: (Member | Payment)[],settings:BusinessSettings) { const money=(minor=0)=>formatBusinessMoney(minor,settings.currency);const todayLocal=()=>businessDate(settings.timezone); const columns = kind === 'members' ? ['member_code', 'full_name', 'phone', 'email', 'joined_date', 'plan_name', 'expiry_date', 'billing_due_date', 'total_charged_paise', 'total_paid_paise', 'balance_paise', 'attendance_count'] : ['id', 'payment_date', 'member_code', 'full_name', 'description', 'method', 'transaction_ref', 'amount_paise', 'reversed_at']; const csv = [columns.map(c=>c.replaceAll('_paise',' ('+settings.currency+')').replaceAll('_',' ')), ...rows.map(row => { const o = row as unknown as Record<string, unknown>; return columns.map(c => c.endsWith('_paise')?money(Number(o[c]??0)):c==='phone'?formatPhone(String(o[c]??'')):String(o[c]??'')); })].map(row => row.map(v => '"' + String(/^[=+@-]/.test(String(v))?"'"+v:v).replaceAll('"', '""') + '"').join(',')).join('\r\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF',csv], { type: 'text/csv;charset=utf-8' })); a.download = `${exportLabel(settings.gym_name)}-${kind}-${todayLocal()}.csv`; a.click(); URL.revokeObjectURL(a.href); }
function CheckinRows({ rows }: {
    rows: Dashboard['recentCheckins'];
}) {const {brand}=useBrand(); return rows.length ? <div className="mini-list">{rows.map((r, i) => <div className="mini-row" key={i}><span className="mini-icon">◷</span><span><b>{r.full_name}</b><small>{r.member_code} · {formatBusinessDate(r.visit_date)}</small></span><strong>{new Date(r.checkin_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: brand.timezone })}</strong></div>)}</div> : <div className="mini-empty">No visits logged yet.</div>; }
function discountSummary(json:string){try{return (JSON.parse(json||'[]') as Array<{name:string;reason?:string}>).map(x=>x.name+(x.reason?' — '+x.reason:'')).join('; ');}catch{return 'Historical discount';}}
function SubscriptionsPage({ plans, members, history, onNewPlan, onEditPlan, onSubscribe, onPlanStatus, onState }: {
    plans: Plan[];
    members: Member[];
    history: Subscription[]; onPlanStatus:(plan:Plan,status:'active'|'inactive'|'archived')=>void;onState:(id:number,state:'active'|'paused'|'cancelled')=>void;
    onNewPlan: () => void;
    onEditPlan: (p: Plan) => void;
    onSubscribe: (id: number) => void;
}) {const {brand}=useBrand();const today=businessDate(brand.timezone);const money=useMoney();const [historyMember,setHistoryMember]=useState(''); return <><div className="page-heading"><div><div className="eyebrow">MEMBERSHIP CATALOGUE</div><h1>Subscriptions</h1><p>Each subscription keeps a separate validity period and billing date.</p></div><button className="button primary" onClick={onNewPlan}>＋ &nbsp;Create plan</button></div><div className="plan-grid">{plans.map(p => <article className="panel plan-card" key={p.id}><span className="consent yes">{durationLabel(p)}</span><h3>{p.name}</h3><strong>{money(p.fee_paise)}</strong><p>{p.description || 'Gym membership plan.'}</p><small>Joining fee {money(p.joining_fee_paise)} · {p.archived_at?'Archived':p.active?'Active':'Inactive'}</small><small>{members.filter(m => m.plan_name === p.name).length} member records</small><div className="row-actions">{!p.archived_at&&<button className="table-action" onClick={() => onEditPlan(p)}>Edit plan</button>}<button className="table-action" onClick={()=>onPlanStatus(p,p.active?'inactive':'active')}>{p.active?'Deactivate':'Activate'}</button>{!p.archived_at&&<button className="table-action" onClick={()=>onPlanStatus(p,'archived')}>Archive plan</button>}</div></article>)}</div>{!plans.length && <section className="panel empty-state"><div className="empty-icon">▤</div><b>No plans configured</b><span>Create a plan to assign subscriptions.</span><button className="button primary" onClick={onNewPlan}>Create first plan</button></section>}<section className="panel table-panel" style={{ marginTop: 14 }}><div className="panel-heading"><div><h2>Member subscription status</h2><p>Assign a plan or start a renewal while retaining past billing records.</p></div></div><div className="table-scroll"><table><thead><tr><th>Member</th><th>Current plan</th><th>Membership expiry</th><th>Billing due</th><th>Outstanding</th><th></th></tr></thead><tbody>{members.map(m => <tr key={m.id}><td><b>{m.full_name}</b><small className="subrow">{m.member_code}</small></td><td>{m.plan_name||'—'}<small className="subrow">{m.membership_status}</small></td><td>{formatBusinessDate(m.expiry_date||'')}</td><td>{formatBusinessDate(m.billing_due_date||'')}</td><td>{money(m.balance_paise ?? 0)}</td><td><button className="table-action" onClick={() => onSubscribe(m.id)}>{m.plan_name ? 'Renew / change' : 'Assign plan'}</button></td></tr>)}</tbody></table></div></section><section className="panel table-panel"><div className="panel-heading"><div><h2>Complete subscription history</h2><p>Every renewal and its billing totals remains available for review.</p><label>Filter member history<select value={historyMember} onChange={e=>setHistoryMember(e.target.value)}><option value="">All members</option>{[...new Map(history.map(s=>[s.member_id,s])).values()].map(s=><option key={s.member_id} value={s.member_id}>{s.member_code} · {s.full_name}</option>)}</select></label></div></div>{history.length ? <div className="table-scroll"><table><thead><tr><th>Member</th><th>Plan</th><th>Membership dates</th><th>Billing due</th><th>Original / discount</th><th>Charged</th><th>Paid</th><th>Balance</th><th>State / action</th></tr></thead><tbody>{history.filter(s=>!historyMember||String(s.member_id)===historyMember).map(s => <tr key={s.id}><td><b>{s.full_name}</b><small className="subrow">{s.member_code}</small></td><td>{s.plan_name}</td><td>{formatBusinessDate(s.start_date)} – {formatBusinessDate(s.expiry_date)}</td><td>{formatBusinessDate(s.billing_due_date)}</td><td>{money(s.fee_paise)}<small className="subrow">Discount {money(s.discount_paise)} · Joining {money(s.joining_fee_paise)}</small><small className="subrow">{discountSummary(s.discount_details_json)}</small></td><td>{money(s.charged_paise ?? s.fee_paise - s.discount_paise)}</td><td>{money(s.paid_paise ?? 0)}</td><td>{money(s.balance_paise ?? 0)}</td><td><span className="consent">{periodStatus(s,today,history.filter(p=>p.member_id===s.member_id))}</span><div className="row-actions">{!s.archived_at&&(s.state==='active'||s.state==='completed'&&periodStatus(s,today,history.filter(p=>p.member_id===s.member_id))==='Active')&&<button onClick={()=>onState(s.id,'paused')}>Pause</button>}{!s.archived_at&&s.state==='paused'&&<button onClick={()=>onState(s.id,'active')}>Resume</button>}{!s.archived_at&&['active','paused'].includes(s.state)&&<button onClick={()=>onState(s.id,'cancelled')}>Cancel membership</button>}</div></td></tr>)}</tbody></table></div> : <div className="mini-empty">No subscription records yet.</div>}</section></>; }
function PaymentsPage({ charges, payments, onPay, onReverse, onReminder, onReceipt,collectedToday,collectedMonth }: {
    charges: Charge[];
    payments: Payment[];collectedToday:number;collectedMonth:number;
    onPay: (chargeId?: number) => void;
    onReverse: (id: number) => void;
    onReminder:(row:Dashboard['dueRows'][number])=>void;onReceipt:(payment:Payment)=>void;
}) {const {brand}=useBrand();const money=useMoney();const [queue,setQueue]=useState("all");const dueDate=businessDate(brand.timezone);const visibleCharges=charges.filter(charge=>queue==="all"|| (queue==="overdue"?charge.due_date<dueDate:charge.due_date===dueDate));const outstanding = charges.reduce((a, c) => a + c.balance_paise, 0); return <><div className="page-heading"><div><h1>Collections</h1><p>Track fees due and money received</p></div><button className="button primary" onClick={() => onPay()}>＋ &nbsp;Record payment</button></div><div className="stat-grid collection-summary"><Stat label="Outstanding" value={money(outstanding)} note={`${charges.length} open charges`} icon="₹"/><Stat label="Collected today" value={money(collectedToday)} note="Receipts less refunds" icon="↗"/><Stat label="Collected this month" value={money(collectedMonth)} note="Actual ledger receipts" icon="▥"/><Stat label="Transaction records" value={String(payments.length)} note="Includes reversals for audit" icon="≡"/></div><section className="panel table-panel"><div className="panel-heading"><div><h2>Pending payments</h2><p>Record payments against a charge. Archived balances stay visible; restore the member before collecting.</p></div></div><div className="member-filters collection-filter"><label>Fees due<select value={queue} onChange={event=>setQueue(event.target.value)}><option value="all">All outstanding</option><option value="today">Due today</option><option value="overdue">Overdue</option></select></label></div>{visibleCharges.length ? <div className="table-scroll"><table><thead><tr><th>Member</th><th>Charge</th><th>Due date</th><th>Amount</th><th>Paid</th><th>Balance</th><th></th></tr></thead><tbody>{visibleCharges.map(c => <tr key={c.charge_id}><td><b>{c.full_name}{c.archived_at?' · Archived':''}</b><small className="subrow">{c.member_code}</small></td><td>{c.description}</td><td>{formatBusinessDate(c.due_date)}</td><td>{money(c.amount_paise)}</td><td>{money(c.amount_paise - c.balance_paise)}</td><td className="due-value">{money(c.balance_paise)}</td><td><div className="row-actions"><button className="table-action" disabled={!!c.archived_at} title={c.archived_at?'Restore this member before recording a payment':undefined} onClick={() => onPay(c.charge_id)}>Record payment</button><button disabled={!c.whatsapp_consent||!!c.archived_at} title={c.whatsapp_consent?'Opens a draft; press Send manually in WhatsApp':'Record member permission in the profile first'} onClick={()=>onReminder({...c,id:c.member_id})}>Send WhatsApp reminder</button></div></td></tr>)}</tbody></table></div> : <div className="mini-empty">{charges.length?"No outstanding charges match this filter.":"No outstanding charges. Assign a membership to create one."}</div>}</section><section className="panel table-panel"><div className="panel-heading"><div><h2>Payment history</h2><p>Reversals remain visible and restore the charge balance.</p></div><button className="button subtle" onClick={() => exportCsv('payments', payments,brand)}>Export CSV</button></div><div className="table-scroll"><table><thead><tr><th>Date</th><th>Member</th><th>Charge</th><th>Method</th><th>Reference</th><th>Amount</th><th>Status / receipt</th></tr></thead><tbody>{payments.map(p => <tr key={p.id}><td>{formatBusinessDate(p.payment_date)}</td><td>{p.full_name}<small className="subrow">{p.member_code}</small></td><td>{p.description || 'Unallocated advance'}</td><td>{p.method.replace('_', ' ')}</td><td>{p.transaction_ref || '—'}</td><td className={p.reversed_at ? 'struck' : 'money'}>{money(p.amount_paise)}</td><td>{p.reversed_at ? <span className="archived">Reversed</span> : <div className="row-actions"><button onClick={() => onReceipt(p)}>Receipt</button><button onClick={() => onReverse(p.id)}>Correct</button></div>}</td></tr>)}</tbody></table></div></section></>; }
function SettingsPage({ settings, backups, onSave, onBackup, onRestore, backupBusy, onStop }: {
    settings: GymSettings | null;
    backups: BackupFile[];
    onSave: (data: FormData) => Promise<void>;
    onBackup: () => void;
    onRestore: (source: File | string) => void;
    backupBusy: boolean;
    onStop: () => void;
}) {const {brand}=useBrand(); return <><div className="page-heading"><div><div className="eyebrow">LOCAL WORKSPACE</div><h1>Settings & recovery</h1><p>Configure this gym and protect the local database.</p><small>GymOS Manager {appVersion} · Developed by Nihal Arfain Ahmed</small></div><div className="row-actions"><a className="button" href="#gym-profile">Gym profile</a><a className="button" href="#operating-preferences" onClick={()=>{const preferences=document.getElementById("operating-preferences");if(preferences instanceof HTMLDetailsElement)preferences.open=true;}}>Front desk</a><a className="button" href="#owner-security">Security</a><a className="button" href="#backup-tools">Go to backups</a></div></div><div className="settings-grid"><section className="panel" id="gym-profile"><div className="panel-heading"><div><h2>Gym profile</h2><p>Used on the dashboard and payment reminders.</p></div></div>{settings&&<ThemeSettings settings={settings} onSave={async values=>{const form=new FormData();Object.entries(values).forEach(([key,value])=>form.set(key,value));await onSave(form);}}/>}{settings&&<details className="settings-disclosure"><summary>Gym identity and receipt details</summary><BusinessSettingsForm key={JSON.stringify(settings)} settings={settings} onSave={onSave}/></details>} {settings&&<details className="settings-disclosure" id="operating-preferences"><summary>Front desk preferences</summary><OperatingSettings settings={settings} onSave={onSave}/><MembershipPolicies settings={settings} onSave={onSave}/></details>}</section><section className="panel" id="owner-security"><div className="panel-heading"><div><h2>Owner password</h2><p>Change the password used to unlock this laptop’s records.</p></div></div><SecuritySettings/><div className="data-location"><small>LOCAL DATABASE LOCATION</small><b>{settings?.dataDirectory ?? '%APPDATA%\\MM Builds Manager'}</b><span>The data file is separate from app updates and remains on this laptop.</span><button type="button" className="button subtle" onClick={onStop}>Close GymOS Manager</button></div></section></div><section className="panel backup-panel" id="backup-tools" aria-labelledby="backup-heading">
      <div className="panel-heading">
        <div><h2 id="backup-heading">Backup & restore</h2><p>GymOS makes daily copies on this laptop while it runs.</p></div>
        <button className="button primary" disabled={backupBusy} onClick={onBackup}>Create and download backup</button>
      </div>
      <div className="backup-summary">
        <div><h3>Keep a copy off this laptop</h3><p>Save a full backup to a private USB drive or another device. It contains member records, payments and other private gym data.</p></div>
        <div><h3>Restore a workspace</h3><p>Restoring replaces the current records and makes a safety copy first. Have the owner username and password from the backup ready.</p><BackupPicker disabled={backupBusy} onRestore={onRestore}/></div>
      </div>
      {backupBusy&&<p className="backup-progress" role="status">Working with your backup…</p>}
      {backups.length ? <div className="table-scroll"><table><thead><tr><th>Backup</th><th>Created</th><th>Size</th><th>Actions</th></tr></thead><tbody>{backups.map(b => {
        const kind = b.filename.startsWith('daily-') ? 'Automatic' : b.filename.startsWith('pre-restore-') ? 'Before restore' : 'Manual';
        return <tr key={b.filename}><td><strong>{kind}</strong><small className="subrow backup-filename" title={b.filename}>{b.filename}</small></td><td>{new Date(b.createdAt).toLocaleString('en-IN',{timeZone:brand.timezone,dateStyle:'medium',timeStyle:'short'})}</td><td>{(b.sizeBytes / 1024).toFixed(1)} KB</td><td><div className="row-actions">{!backupBusy&&<a className="table-action" download={exportLabel(brand.gym_name)+'-'+b.filename} href={`/api/backups/${encodeURIComponent(b.filename)}/download`}>Download</a>}<button disabled={backupBusy} onClick={() => onRestore(b.filename)}>Restore</button></div></td></tr>;
      })}</tbody></table></div> : <div className="mini-empty">No local backups are listed yet. Create a backup to download a copy now.</div>}
    </section></>; }
function MemberTable({members,onProfile,onEdit,onArchive,onSubscribe}:{members:Member[];onProfile:(id:number)=>void;onEdit:(member:Member)=>void;onArchive:(member:Member)=>void;onSubscribe:(id:number)=>void}){const money=useMoney();return <div className="table-scroll"><table className="member-register-table" role="table" aria-label="Member register"><thead role="rowgroup"><tr role="row"><th scope="col">Member</th><th scope="col">Membership</th><th scope="col">Visits</th><th scope="col">Charges / payments</th><th scope="col">Payment status</th><th scope="col">Actions</th></tr></thead><tbody role="rowgroup">{members.map(m=>{const label=!m.charge_count?'No fees assigned':m.total_charged_paise===0?'No payment required':m.balance_paise===0?'Paid':m.has_partial_charge?'Partially paid':'Unpaid';return <tr key={m.id} role="row"><td role="cell"><button className="profile-name" onClick={()=>onProfile(m.id)}>{m.full_name}</button><small className="subrow">{m.member_code}{m.archived_at?' · Archived':''}</small><small className="subrow">{formatPhone(m.phone)}</small><small className="subrow">Joined {formatBusinessDate(m.joined_date)}</small></td><td role="cell"><b>{m.membership_status}</b><small className="subrow">{m.plan_name||'Assign a plan'}</small>{m.expiry_date&&<small className="subrow">{formatBusinessDate(m.start_date!)} — {formatBusinessDate(m.expiry_date)}</small>}</td><td role="cell" className="member-visits">{m.attendance_count}</td><td role="cell" className="member-amounts"><b className="billing-amount">{money(m.total_charged_paise)}</b><small className="subrow">{money(m.total_paid_paise)} paid</small></td><td role="cell" className="member-payment"><b className="payment-badge" data-payment-status={label}>{label}</b>{m.has_partial_charge&&m.has_unpaid_charge&&<div className="subrow">Also has an unpaid charge</div>}{m.has_overdue_charge&&<div className="subrow"><span className="payment-badge overdue">Overdue</span></div>}<small className="subrow">{money(m.balance_paise)} outstanding</small></td><td role="cell" className="member-actions"><div className="row-actions"><button onClick={()=>onEdit(m)}>Edit</button>{!m.archived_at&&<button onClick={()=>onSubscribe(m.id)}>{m.has_membership?'Renew / change':'Assign plan'}</button>}<button className="archive-action" onClick={()=>onArchive(m)}>{m.archived_at?'Restore':'Archive'}</button></div></td></tr>;})}</tbody></table></div>;}

function MemberModal({ member, busy, error, onClose, onSubmit }: {
    member?: Member;
    busy: boolean;
    error: string;
    onClose: () => void;
    onSubmit: (data: FormData) => void;
}) {const {brand}=useBrand();const todayLocal=()=>businessDate(brand.timezone);
    return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget)
        onClose(); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header><div><div className="eyebrow">MEMBER PROFILE</div><h2 id="modal-title">{member ? 'Edit member' : 'Add a member'}</h2></div><button className="close" onClick={onClose} aria-label="Close">×</button></header><form onSubmit={e => { e.preventDefault(); onSubmit(new FormData(e.currentTarget)); }}><div className="form-grid"><label>Full name<input name="fullName" defaultValue={member?.full_name} required autoFocus/></label><label>Mobile number<PhoneField defaultValue={member?.phone}/></label><label><span>Email <small>(optional)</small></span><input name="email" type="email" defaultValue={member?.email}/></label><label>Joining date<input name="joinedDate" type="date" defaultValue={member?.joined_date ?? todayLocal()} required/></label><label className="span-2">Notes<textarea name="notes" rows={3} defaultValue={member?.notes}/></label><label className="consent-check span-2"><input name="whatsappConsent" type="checkbox" defaultChecked={!!member?.whatsapp_consent}/><span><b>WhatsApp reminder permission</b><small>Record the member’s opt-in before preparing payment reminders.</small></span></label></div>{error && <div className="form-error" role="alert">{error}</div>}<footer><button className="button subtle" type="button" onClick={onClose}>Cancel</button><button className="button primary" disabled={busy}>{busy ? 'Saving…' : member ? 'Save changes' : 'Add to register'}</button></footer></form></section></div>;
}
function PaymentModal({ charges, targetMember, targetCharge, busy, error, onClose, onSubmit }: {
    charges: Charge[];
    targetMember?: number;targetCharge?:number;
    busy: boolean;
    error: string;
    onClose: () => void;
    onSubmit: (data: FormData) => void;
}) {
    const {brand}=useBrand(),money=useMoney();
    const [requestKey]=useState(()=>crypto.randomUUID());
    const initial=selectedPaymentCharge(charges,targetCharge,targetMember);
    const [chargeId,setChargeId]=useState(initial?String(initial.charge_id):'');
    const [amount,setAmount]=useState('');
    const charge=charges.find(row=>String(row.charge_id)===chargeId);
    let received=0;
    try {received=parseRupees(amount);} catch {}
    const validAmount=!!charge&&received>0&&received<=charge.balance_paise;
    return <div className="modal-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget&&!busy)onClose();}}>
      <section className="modal payment-dialog" role="dialog" aria-modal="true" aria-labelledby="payment-dialog-title">
        <header><div><h2 id="payment-dialog-title">Record a payment</h2>{charge&&<small>{charge.member_code} · {charge.full_name}</small>}</div>
          <button type="button" aria-label="Close dialog" className="close" disabled={busy} onClick={onClose}>×</button></header>
        {charge?<form onSubmit={event=>{
          event.preventDefault();
          if(validAmount&&!busy)onSubmit(new FormData(event.currentTarget));
        }}>
          <input type="hidden" name="requestKey" value={requestKey}/>
          <div className="charge-layout">
            <div className="form-grid">
              <label className="span-2">Open charge<select name="chargeId" value={chargeId} onChange={event=>{setChargeId(event.target.value);setAmount('');}}>
                {charges.map(row=><option key={row.charge_id} value={row.charge_id}>{row.full_name} · {row.description} · {money(row.balance_paise)} due</option>)}
              </select></label>
              <label>Amount received ({brand.currency})<MoneyInput name="amount" min="0.01" step="0.01" max={charge.balance_paise/100} value={amount} onChange={event=>setAmount(event.target.value)} required/></label>
              <label>Payment date<input name="paymentDate" type="date" defaultValue={businessDate(brand.timezone)} required/></label>
              <button type="button" className="button subtle payment-full-balance" disabled={busy} onClick={()=>setAmount((charge.balance_paise/100).toFixed(2))}>Use full balance</button>
              <label>Method<select name="method">{brand.payment_methods.split(',').map(method=><option key={method} value={method}>{({cash:'Cash',upi:'UPI (manually confirmed)',bank_transfer:'Bank transfer',card:'Card',other:'Other'} as Record<string,string>)[method]}</option>)}</select></label>
              <label className="span-2"><span>Transaction reference <small>(optional)</small></span><input name="transactionRef"/></label>
              <label className="span-2"><span>Notes <small>(optional)</small></span><textarea name="note" rows={2}/></label>
            </div>
            <section className="quote-summary" aria-label="Payment preview" aria-live="polite">
              <h3>Payment preview</h3>
              <p>{charge.description} · Due {formatBusinessDate(charge.due_date)}</p>
              <dl><dt>Current balance</dt><dd>{money(charge.balance_paise)}</dd><dt>Amount received</dt><dd>{validAmount?money(received):'—'}</dd>
                <dt>Balance after payment</dt><dd className="subscription-total">{validAmount?money(charge.balance_paise-received):'—'}</dd></dl>
              <small>Enter the amount you have received. GymOS records it against this charge.</small>
            </section>
          </div>
          {received>charge.balance_paise&&<p className="form-error" role="alert">This payment exceeds the charge balance. Use an advance payment to record extra money separately.</p>}
          {error&&<p className="form-error" role="alert">{error}</p>}
          <footer><button className="button subtle" type="button" disabled={busy} onClick={onClose}>Cancel</button><button className="button primary" disabled={busy||!validAmount}>{busy?'Saving…':'Confirm received payment'}</button></footer>
        </form>:<div className="empty-state"><b>No open charges to receive payment against</b><span>Assign a subscription first to create a charge.</span><button type="button" className="button" onClick={onClose}>Close</button></div>}
      </section>
    </div>;
}

function ComingSoon({ page, onMembers }: {
    page: string;
    onMembers: () => void;
}) { return <><div className="page-heading"><div><div className="eyebrow">GYMOS MANAGER</div><h1>{page}</h1><p>This module is scheduled for the next implementation checkpoint.</p></div></div><section className="panel coming"><div className="empty-icon">✳</div><h2>{page} is up next</h2><p>The owner login and persistent member register are in place. Continue adding members while the next billing features are built.</p><button className="button primary" onClick={onMembers}>Go to member register</button></section></>; }
createRoot(document.getElementById('root')!).render(<React.StrictMode><BrandProvider><App /></BrandProvider></React.StrictMode>);
