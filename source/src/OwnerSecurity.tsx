import {useEffect,useState,type ComponentProps} from 'react';
import {createPortal,flushSync} from 'react-dom';

export function PasswordField({label,...input}:ComponentProps<'input'>&{label:string}){
  const [visible,setVisible]=useState(false);
  return <div className="password-field">
    <label>{label}<input maxLength={1024} {...input} type={visible?'text':'password'}/></label>
    <button type="button" className="button subtle" aria-label={`${visible?'Hide':'Show'} ${label.toLowerCase()}`} onClick={()=>setVisible(!visible)}>{visible?'Hide':'Show'}</button>
  </div>;
}

async function securityRequest<T>(path:string,form:FormData):Promise<T>{
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(form))});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error??'The account request could not be completed.');
  return data;
}

export function RecoveryCodes({codes,onDone}:{codes:string[];onDone:()=>void}){
  const [printing,setPrinting]=useState(false);
  useEffect(()=>{
    const finishPrinting=()=>setPrinting(false);
    window.addEventListener('afterprint',finishPrinting);
    return()=>window.removeEventListener('afterprint',finishPrinting);
  },[]);
  const codeList=<ul>{codes.map(code=><li key={code}><code>{code}</code></li>)}</ul>;
  return <section className="recovery-codes" aria-label="Your offline recovery codes">
    <h3>Save your offline recovery codes</h3>
    <p>Each code works once. Save them somewhere private and separate from this laptop. The app shows this set only now. Restoring a database backup requires you to generate a fresh set.</p>
    {codeList}
    <div className="row-actions">
      <button type="button" className="button" onClick={()=>{
        const url=URL.createObjectURL(new Blob(['GymOS Manager offline recovery codes. Keep private.\n\n',codes.join('\n'),'\n'],{type:'text/plain'}));
        const a=document.createElement('a');a.href=url;a.download='GymOS-private-recovery-codes.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }}>Save private copy</button>
      <button type="button" className="button" disabled={printing} onClick={()=>{
        flushSync(()=>setPrinting(true));
        window.print();
      }}>Print private copy</button>
      <button type="button" className="button primary" onClick={onDone}>Done</button>
    </div>
    <p className="recovery-print-hint">Use a private printer and collect the page immediately.</p>
    {printing&&createPortal(<article className="recovery-print">
      <p>GymOS Manager</p>
      <h1>Private offline recovery codes</h1>
      <p>Keep this page in a secure place separate from your laptop. Each code works once. Cross it out after use.</p>
      {codeList}
      <p>To reset your password, open GymOS and choose Forgot password? on the sign-in screen.</p>
    </article>,document.body)}
  </section>;
}

export function RecoveryForm({onCancel,onRecovered}:{onCancel:()=>void;onRecovered:()=>void}){
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  return <form onSubmit={async e=>{
    e.preventDefault();
    if(busy)return;
    const form=new FormData(e.currentTarget);
    if(form.get('newPassword')!==form.get('confirm')){
      setError('The two new passwords do not match.');
      return;
    }
    setError('');
    setBusy(true);
    try{await securityRequest('/api/recovery/reset',form);onRecovered();}
    catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }}>
    <p>Use one unused offline recovery code for this installation to set a new password. Your gym records stay intact.</p>
    <label>Recovery code<input name="code" required maxLength={64} spellCheck={false} autoComplete="off" autoCapitalize="characters" aria-describedby="recovery-code-hint" disabled={busy}/></label>
    <p className="hint" id="recovery-code-hint">Look for four groups of eight characters in your saved or printed copy. You can paste the code with its hyphens.</p>
    <PasswordField label="New password" name="newPassword" autoComplete="new-password" required minLength={12} disabled={busy}/>
    <PasswordField label="Confirm new password" name="confirm" autoComplete="new-password" required minLength={12} disabled={busy}/>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <button className="button primary full" disabled={busy}>{busy?'Resetting…':'Reset password'}</button>
    <button type="button" className="button subtle full" disabled={busy} onClick={onCancel}>Return to sign in</button>
    <details>
      <summary>Can’t find your recovery codes?</summary>
      <p>Check where you saved or printed your private copy. Password reset on this installation requires an unused code. Keep the existing installation and backups so your records are preserved.</p>
    </details>
  </form>;
}

export function SecuritySettings(){
  const [codes,setCodes]=useState<string[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [passwordError,setPasswordError]=useState('');
  const [passwordBusy,setPasswordBusy]=useState(false);
  const [passwordChanges,setPasswordChanges]=useState(0);
  const [passwordChanged,setPasswordChanged]=useState(false);
  return <>
    <form className="settings-form" aria-label="Change owner password" key={passwordChanges} onSubmit={async e=>{
      e.preventDefault();
      if(passwordBusy)return;
      setPasswordError('');
      setPasswordChanged(false);
      const form=new FormData(e.currentTarget);
      if(form.get('newPassword')!==form.get('confirm')){
        setPasswordError('The two new passwords do not match.');
        return;
      }
      setPasswordBusy(true);
      try{
        await securityRequest('/api/settings/password',form);
        setPasswordChanges(count=>count+1);
        setPasswordChanged(true);
      }catch(error){
        setPasswordError((error as Error).message);
      }finally{
        setPasswordBusy(false);
      }
    }}>
      <PasswordField label="Current password" name="currentPassword" autoComplete="current-password" required disabled={passwordBusy}/>
      <PasswordField label="New password" name="newPassword" autoComplete="new-password" required minLength={12} disabled={passwordBusy}/>
      <PasswordField label="Confirm new password" name="confirm" autoComplete="new-password" required minLength={12} disabled={passwordBusy}/>
      <p className="hint">Use at least 12 characters. Changing the password signs out other sessions.</p>
      {passwordError&&<p className="form-error" role="alert">{passwordError}</p>}
      {passwordChanged&&<p role="status">Owner password changed. Use the new password next time you sign in.</p>}
      <button className="button" disabled={passwordBusy}>{passwordBusy?'Changing password…':'Change password'}</button>
    </form>
    <div className="settings-form">
      {codes.length?<RecoveryCodes codes={codes} onDone={()=>setCodes([])}/>:<form onSubmit={async e=>{
        e.preventDefault();const target=e.currentTarget;const form=new FormData(target);setBusy(true);setError('');
        try{const response=await securityRequest<{recoveryCodes:string[]}>('/api/settings/recovery-codes',form);setCodes(response.recoveryCodes);target.reset();}
        catch(error){setError((error as Error).message);}
        finally{setBusy(false);}
      }}>
        <h3>Offline recovery codes</h3>
        <p>Generating codes replaces any existing codes on this installation.</p>
        <PasswordField label="Current password" name="currentPassword" autoComplete="current-password" required/>
        {error&&<div className="form-error" role="alert">{error}</div>}
        <button className="button" disabled={busy}>{busy?'Generating…':'Generate new recovery codes'}</button>
      </form>}
    </div>
  </>;
}
