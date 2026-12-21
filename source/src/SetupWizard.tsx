import {useEffect,useState} from 'react';
import {DEFAULT_BUSINESS,type BusinessSettings} from '../shared/business.ts';
import {durationLabel,type CatalogPlan} from '../shared/membership.ts';
import {parseRupees} from '../shared/money.ts';
import {ThemeSettings} from './ThemeSettings.tsx';
import {PlanModal} from './MembershipForms.tsx';
import {useBrand,useMoney} from './branding.tsx';
import {PhoneField,useModalAccessibility} from './ui.tsx';
import {PasswordField,RecoveryCodes} from './OwnerSecurity.tsx';
import {BackupPicker} from './BackupControls.tsx';

const steps=['welcome','gym','contact','owner','theme','plans','payments','dates','reminders','backup','review'];
const titles=['Welcome','Your gym','Business contacts','Owner account','Theme','Membership plans','Payment methods','Due dates','WhatsApp preferences','Backup & recovery','Review & finish'];
const phases=[
  {title:'Gym and owner',first:0,last:3},
  {title:'Front desk preferences',first:4,last:8},
  {title:'Backup and review',first:9,last:10},
];
async function request<T>(url:string,body?:unknown,method=body?'PUT':'GET'):Promise<T>{const response=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const value=await response.json();if(!response.ok)throw new Error(value.error||'Setup could not be saved. Please retry.');return value;}
export function SetupWizard({authenticated,initial,onDone,onRestore,restoreBusy,restoreError}:{authenticated:boolean;initial?:BusinessSettings;onDone:()=>Promise<void>;onRestore?:(file:File)=>void;restoreBusy?:boolean;restoreError?:string}){
  const {setBrand}=useBrand(),money=useMoney();
  const [settings,setSettings]=useState(initial??DEFAULT_BUSINESS),[step,setStep]=useState(initial?.onboarding_step??'welcome');
  const [plans,setPlans]=useState<CatalogPlan[]>([]),[newPlan,setNewPlan]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[logo,setLogo]=useState(initial?.logo_data_url??'');
  const [recoveryCodes,setRecoveryCodes]=useState<string[]>([]);
  useModalAccessibility(newPlan,()=>{if(!busy)setNewPlan(false);});
  useEffect(()=>{if(authenticated){request<CatalogPlan[]>('/api/plans').then(setPlans).catch(e=>setError(e.message));}else{request<BusinessSettings>('/api/setup/draft').then(value=>{setSettings(value);setLogo(value.logo_data_url);setStep(value.onboarding_step==='complete'?'welcome':value.onboarding_step);setBrand(value);}).catch(e=>setError(e.message));}},[authenticated]);
  const index=Math.max(0,steps.indexOf(step));
  const phase=phases.find(group=>index>=group.first&&index<=group.last)!;
  async function run(action:()=>Promise<void>){setBusy(true);setError('');try{await action();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  async function move(next:string,fields:Record<string,unknown>={}){
    const value=await request<BusinessSettings>(authenticated?'/api/onboarding':'/api/setup/draft',{...fields,step:next});setSettings(value);setBrand(value);setStep(next);
  }
  function formNext(form:FormData,next:string){void run(()=>move(next,Object.fromEntries(form.entries())));}
  const next=index===2&&authenticated?'theme':steps[index+1]??'review';
  const previous=index===4&&authenticated?'contact':steps[index-1];
  async function finish(form:FormData){await run(async()=>{const result=await request<{settings:BusinessSettings;filename:string}>('/api/onboarding/finish',{backupAcknowledged:form.get('backupAcknowledged')==='on'},'POST');setBrand(result.settings);const link=document.createElement('a');link.href='/api/backups/'+encodeURIComponent(result.filename)+'/download';link.download=result.filename;link.click();await onDone();});}
  return <main className="setup-page">
    <aside className="setup-rail"><h1>GymOS Manager</h1>
      <ol className="setup-phases" aria-label="Setup phases">
        {phases.map(group=><li key={group.title} aria-current={group===phase?'step':undefined}>
          <strong>{group.title}</strong>
          <span>{index>group.last?'Complete':group===phase?titles[index]:'Coming up'}</span>
        </li>)}
      </ol>
      <p>Your progress is saved on this laptop. You can continue later.</p>
    </aside>
    <section className="setup-content">
      <div className="setup-progress"><span>{phase.title}</span><span>Step {index+1} of {steps.length}</span>
        <progress aria-label="Setup progress" value={index} max={steps.length}/>
      </div>
      <h2>{titles[index]}</h2>
    {step==='welcome'&&<><p>A private workspace for your memberships, attendance, payments and outstanding fees. Core work stays available without internet.</p><div className="setup-alert"><p>Start with your own gym name and plans. No demonstration members or customer records are included.</p><p>There is no required cloud subscription or online activation.</p></div><button className="button primary" disabled={busy} onClick={()=>void run(()=>move('gym'))}>Set up my gym</button></>}
    {step==='gym'&&<form key={step} onSubmit={e=>{e.preventDefault();formNext(new FormData(e.currentTarget),'contact');}}><label>Gym name<input autoFocus name="gym_name" required maxLength={100} defaultValue={settings.gym_name==='Your gym'?'':settings.gym_name}/></label><label>Gym tagline (optional)<input name="tagline" maxLength={160} defaultValue={settings.tagline}/></label><label>Logo (optional, PNG or JPEG up to 200 KB)<input type="file" accept="image/png,image/jpeg" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>200*1024||!['image/png','image/jpeg'].includes(file.type)){setError('Choose a PNG or JPEG smaller than 200 KB.');return;}const reader=new FileReader();reader.onerror=()=>setError('This logo could not be read.');reader.onload=()=>{setLogo(String(reader.result));setError('');};reader.readAsDataURL(file);}}/></label><input name="logo_data_url" type="hidden" value={logo}/>{logo&&<img className="logo-preview" src={logo} alt="Your gym logo preview"/>}<button className="button primary" disabled={busy}>Save & continue</button></form>}
    {step==='contact'&&<form key={step} onSubmit={e=>{e.preventDefault();formNext(new FormData(e.currentTarget),next);}}><p>Optional business details used on receipts and reports. These are separate from member phone numbers.</p><label>Contact phone<PhoneField name="phone" defaultValue={settings.phone} required={false}/></label><label>Business WhatsApp contact<PhoneField name="whatsapp_phone" defaultValue={settings.whatsapp_phone} required={false}/></label><label>Address<textarea name="address" maxLength={500} defaultValue={settings.address}/></label><label>Email<input name="email" type="email" maxLength={254} defaultValue={settings.email}/></label><button className="button primary" disabled={busy}>Save & continue</button></form>}
    {step==='owner'&&!authenticated&&(recoveryCodes.length?<RecoveryCodes codes={recoveryCodes} onDone={()=>void run(onDone)}/>:<form onSubmit={e=>{
      e.preventDefault();const form=new FormData(e.currentTarget);
      void run(async()=>{
        if(form.get('password')!==form.get('confirm'))throw new Error('The two passwords do not match.');
        const result=await request<{recoveryCodes:string[]}>('/api/setup',{...Object.fromEntries(form),guided:true},'POST');
        setRecoveryCodes(result.recoveryCodes);
      });
    }}>
      <p>Use a password with at least 12 characters. Save the recovery codes shown after setup so you can reset it offline.</p>
      <label>Owner name<input name="ownerName" required maxLength={80} autoComplete="name"/></label>
      <label>Username<input name="username" required minLength={3} maxLength={32} autoComplete="username"/></label>
      <PasswordField label="Create password" name="password" autoComplete="new-password" required minLength={12}/>
      <PasswordField label="Confirm password" name="confirm" autoComplete="new-password" required minLength={12}/>
      <button className="button primary" disabled={busy}>Create owner account</button>
    </form>)}
    {step==='owner'&&authenticated&&<><p>Your owner account has already been secured.</p><button className="button primary" onClick={()=>void run(()=>move('theme'))}>Continue</button></>}
    {authenticated&&step==='theme'&&onRestore&&<section className="setup-replacement" aria-labelledby="setup-replacement-title">
      <div><h3 id="setup-replacement-title">Moving from another laptop?</h3><p>Restore your full GymOS backup here, then sign in with the owner credentials from that backup.</p></div>
      <BackupPicker disabled={busy||restoreBusy} onRestore={onRestore}/>
      {restoreBusy&&<p role="status">Verifying and restoring the backup…</p>}
      {restoreError&&<p className="form-error" role="alert">{restoreError}</p>}
    </section>}
    {step==='theme'&&<><ThemeSettings settings={settings} showHeading={false} disabled={restoreBusy} onSave={async fields=>{const value=await request<BusinessSettings>('/api/settings',fields);setSettings(value);setBrand(value);}}/><button className="button primary" disabled={busy||restoreBusy} onClick={()=>void run(()=>move('plans'))}>Continue with this theme</button></>}
    {step==='plans'&&<><p>Create your own names, prices and exact-day or calendar durations. No plan is preloaded or sold as paid.</p>{plans.map(plan=><div className="setup-plan" key={plan.id}><b>{plan.name}</b><p>{durationLabel(plan)} · {money(plan.fee_paise)}{plan.joining_fee_paise?` · Joining fee ${money(plan.joining_fee_paise)}`:''}</p></div>)}<div className="row-actions"><button className="button" disabled={busy} onClick={()=>setNewPlan(true)}>Create a plan</button><button className="button primary" disabled={busy||!plans.length} onClick={()=>void run(()=>move('payments'))}>Continue</button></div></>}
    {step==='payments'&&<form key={step} onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);void run(()=>move('dates',{payment_methods:form.getAll('method').join(',')}));}}><p>Choose how you accept money. These record owner-confirmed receipts; no payment gateway is connected.</p>{[['cash','Cash'],['upi','UPI — manually confirmed'],['bank_transfer','Bank transfer'],['card','Card — manually confirmed'],['other','Other']].map(([value,label])=><label className="consent-check" key={value}><input type="checkbox" name="method" value={value} defaultChecked={settings.payment_methods.split(',').includes(value!)}/><span>{label}</span></label>)}<button className="button primary" disabled={busy}>Save & continue</button></form>}
    {step==='dates'&&<form key={step} onSubmit={e=>{e.preventDefault();formNext(new FormData(e.currentTarget),'reminders');}}><p>Choose the default payment due date for new membership agreements. Expiry remains a separate date; existing agreements are never recalculated.</p><label>Days after membership start (0 means due on the start date)<input name="due_offset_days" type="number" min="0" max="365" required defaultValue={settings.due_offset_days}/></label><p>You can override the due date before confirming a subscription. Pausing changes access status and does not extend dates or forgive debt.</p><button className="button primary" disabled={busy}>Save & continue</button></form>}
    {step==='reminders'&&<form key={step} onSubmit={e=>{e.preventDefault();formNext(new FormData(e.currentTarget),'backup');}}><label>Manual WhatsApp reminders<select name="whatsapp_reminders" defaultValue={settings.whatsapp_reminders}><option value="enabled">Enabled — owner reviews and presses Send</option><option value="disabled">Disabled</option></select></label><p>Internet and a linked WhatsApp account are required only when you choose to send. Record each member's permission first. Opening a chat never confirms delivery.</p><button className="button primary" disabled={busy}>Save & continue</button></form>}
    {step==='backup'&&<><p>GymOS makes daily local snapshots while running. A lost or damaged laptop can also lose local backups.</p><ol><li>Open Settings → Backup &amp; restore and choose Create and download backup.</li><li>Keep a dated copy on a private USB drive or another device.</li><li>On a replacement laptop, restore the full SQLite file and sign in using the owner credentials from that backup.</li></ol><p>Finishing setup creates a full backup and requests its download. Use the SQLite backup to restore your workspace.</p><button className="button primary" disabled={busy} onClick={()=>void run(()=>move('review'))}>Review my setup</button></>}
    {step==='review'&&<form onSubmit={e=>{e.preventDefault();void finish(new FormData(e.currentTarget));}}><dl className="setup-review"><dt>Gym</dt><dd>{settings.gym_name}</dd><dt>Theme</dt><dd>{settings.theme_preset}</dd><dt>Plans</dt><dd>{plans.map(p=>p.name).join(', ')||'Return to Membership plans to create a plan.'}</dd><dt>Payment methods</dt><dd>{settings.payment_methods.replaceAll('_',' ').replaceAll(',',', ')}</dd><dt>Payment due</dt><dd>{settings.due_offset_days} days after membership start</dd><dt>WhatsApp</dt><dd>{settings.whatsapp_reminders} · manual only</dd></dl><label className="consent-check"><input name="backupAcknowledged" type="checkbox" required/><span>I understand that I must keep a full backup outside this laptop and retain my owner password.</span></label><button className="button primary" disabled={busy}>{busy?'Saving & creating backup…':'Finish & open my dashboard'}</button></form>}
    {error&&<p className="form-error" role="alert">{error}</p>}{index>0&&<div className="setup-actions"><button className="button subtle" disabled={busy||restoreBusy} onClick={()=>void run(()=>move(previous??'welcome'))}>Back</button></div>}

  </section>{newPlan&&<PlanModal busy={busy} error={error} onClose={()=>setNewPlan(false)} onSubmit={form=>void run(async()=>{await request('/api/plans',{name:String(form.get('name')),durationUnit:String(form.get('durationUnit')),durationValue:Number(form.get('durationValue')),feePaise:parseRupees(String(form.get('fee'))),joiningFeePaise:parseRupees(String(form.get('joiningFee'))),description:String(form.get('description')||'')},'POST');setPlans(await request<CatalogPlan[]>('/api/plans'));setNewPlan(false);})}/>}</main>;
}
