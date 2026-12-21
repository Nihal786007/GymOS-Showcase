import {useState} from 'react';
import {formatPhone} from '../shared/phone.mjs';
import {editedReminderUrl,type ReminderDraft} from '../shared/member-reminders.ts';
export type {ReminderDraft} from '../shared/member-reminders.ts';

async function checkConnection(){
  if(!navigator.onLine)throw new Error('offline');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),3500);
  try{
    const response=await fetch('https://www.whatsapp.com/favicon.ico?gymos-check='+Date.now(),{mode:'no-cors',cache:'no-store',signal:controller.signal});
    if(response.type!=='opaque'&&!response.ok)throw new Error('unavailable');
  }finally{clearTimeout(timer);}
}

export function ReminderDialog({draft,onClose}:{draft:ReminderDraft;onClose:()=>void}){
  const [text,setText]=useState(draft.text),[error,setError]=useState(''),[requested,setRequested]=useState(false),[busy,setBusy]=useState(false),[readyLink,setReadyLink]=useState('');
  async function prepare(){
    setError('');setReadyLink('');setRequested(false);
    let url:string;
    try{url=editedReminderUrl(draft.phone,text);}catch(e){setError((e as Error).message);return;}
    setBusy(true);
    try{
      try{await checkConnection();}
      catch{throw new Error('WhatsApp could not be reached. Check your internet connection and try again. Your draft is still here.');}
      if(window.gymos){await window.gymos.openWhatsApp(url);setRequested(true);}
      else setReadyLink(url);
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  return <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="whatsapp-review-title">
    <header><h2 id="whatsapp-review-title">Review WhatsApp message</h2><button className="close" aria-label="Close reminder" onClick={onClose}>×</button></header>
    <div className="reminder-review">
      <p><b>{draft.name}</b> · {formatPhone(draft.phone)}</p>
      <label className="reminder-message">Message<textarea rows={6} value={text} disabled={busy} onChange={e=>{setText(e.target.value);setReadyLink('');setRequested(false);setError('');}}/></label>
      <p>Review the recipient and press Send in WhatsApp yourself.</p>
      {requested&&<p role="status">Chat opening requested. No delivery status has been recorded.</p>}
      {error&&<p role="alert" className="form-error">{error}</p>}
    </div>
    <footer className="reminder-actions"><button className="button subtle" onClick={onClose}>Close</button>
    {readyLink?<a className="button primary" href={readyLink} target="_blank" rel="noopener noreferrer" onClick={()=>setRequested(true)}>Open WhatsApp draft</a>:<button className="button primary" disabled={busy||!text.trim()} onClick={()=>void prepare()}>{busy?'Checking connection…':window.gymos?'Open WhatsApp draft':'Check connection'}</button>}</footer>
  </section></div>;
}
