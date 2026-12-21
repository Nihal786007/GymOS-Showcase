import {useBrand} from './branding.tsx';
import {formatBusinessMoney} from '../shared/business.ts';
import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react';
import { formatPhone, normalizeIndianPhone, tryIndianPhone, PHONE_ERROR } from '../shared/phone.mjs';
import { parseRupees } from '../shared/money.ts';

export function Icon({name}:{name:string}){
  const paths:Record<string,string>={
    dashboard:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    members:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M16 3a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.87 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    subscriptions:'M4 4h16v17l-4-2-4 2-4-2-4 2V4z M8 8h8 M8 12h6',
    payments:'M5 4h14 M5 8h14 M7 4c8 0 8 8 0 8l10 8',
    attendance:'M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2 M8 15l3 3 5-5',
    reports:'M4 20h17 M7 16V9 M12 16V4 M17 16v-6',
    settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M9 3h6l1 3 3 1 2 5-2 2-1 4-4 3-3-2-4-1-3-4 2-3 1-4z',
    clock:'M12 8v5l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
    check:'M4 12l5 5L20 6',
    warning:'M12 3 2 21h20L12 3z M12 9v5 M12 17v1',
    inactive:'M4 6l7 7 4-4 6 6 M16 15h5v-5',
  };
  const aliases:Record<string,string>={'◫':'dashboard','♙':'members','▤':'subscriptions','₹':'payments','◷':'clock','▥':'reports','⚙':'settings','◉':'attendance','✳':'check','✓':'check','⌛':'clock','↘':'inactive','⚠':'warning','↗':'reports','≡':'payments'};
  return <svg className="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[aliases[name]||name]||paths.clock}/></svg>;
}
export function PhoneField({name='phone',defaultValue='',required=true}:{name?:string;defaultValue?:string;required?:boolean}){
  const recognized=tryIndianPhone(defaultValue);
  const [preserve,setPreserve]=useState(!!defaultValue&&!recognized);
  const [value,setValue]=useState(recognized?recognized.slice(3):'');
  const [touched,setTouched]=useState(false);
  const input=useRef<HTMLInputElement>(null);const id=useId();
  let error='';try{if(required||value.trim())normalizeIndianPhone(value);}catch(e){error=(e as Error).message;}
  useEffect(()=>{input.current?.setCustomValidity(error);},[error,preserve]);
  if(preserve)return <div className="legacy-phone"><input type="hidden" name={name} value={defaultValue}/><p>Saved number: <b>{formatPhone(defaultValue)}</b></p><small>This number needs review. It will be kept unchanged until you correct it.</small><button className="text-button" type="button" onClick={()=>{setPreserve(false);setTouched(true);}}>Correct mobile number</button></div>;
  return <div className="phone-field"><div className={'phone-input'+(touched&&error?' invalid':'')}><span aria-hidden="true">+91</span><input ref={input} name={name} type="tel" inputMode="numeric" autoComplete="tel-national" aria-label="10-digit Indian mobile number" aria-invalid={touched&&!!error} aria-describedby={id} value={value} required={required} maxLength={20} placeholder="9876543210" onChange={e=>{const raw=e.target.value;const normalized=tryIndianPhone(raw);setValue(normalized?normalized.slice(3):raw);}} onBlur={()=>setTouched(true)} onInvalid={()=>setTouched(true)}/></div><small id={id} className={touched&&error?'field-error':'field-hint'}>{touched&&error?(error||PHONE_ERROR):'Enter 10 digits. +91 is already included.'}</small></div>;
}
export function MoneyInput(props:InputHTMLAttributes<HTMLInputElement>){
  const {brand}=useBrand();const symbol=new Intl.NumberFormat('en-IN',{style:'currency',currency:brand.currency}).formatToParts(0).find(p=>p.type==='currency')?.value;
  const [raw,setRaw]=useState(String(props.defaultValue??''));
  let tiny=false;try{const amount=parseRupees(String(props.value??raw));tiny=amount>0&&amount<100;}catch{}
  return <div className="money-field"><div className="money-input"><span aria-hidden="true">{symbol}</span><input {...props} type="number" inputMode="decimal" onChange={e=>{setRaw(e.target.value);props.onChange?.(e);}}/></div>{tiny&&<small className="field-warning">This is less than {formatBusinessMoney(100,brand.currency)}. Check the amount before saving.</small>}</div>;
}
export function useModalAccessibility(active:boolean,onClose:()=>void){
  const close=useRef(onClose);close.current=onClose;
  const focusBefore=useRef<HTMLElement|null>(null);
  useEffect(()=>{
    if(!active){const remember=(event:FocusEvent)=>{const element=event.target;if(element instanceof HTMLElement&&!element.closest('.modal-backdrop'))focusBefore.current=element;};document.addEventListener('focusin',remember);return()=>document.removeEventListener('focusin',remember);}
    const previous=focusBefore.current;
    const overflow=document.body.style.overflow;document.body.style.overflow='hidden';
    const selector='.modal-backdrop [role="dialog"],.modal-backdrop [role="alertdialog"]';
    const frame=requestAnimationFrame(()=>{const panel=document.querySelector<HTMLElement>(selector);const title=panel?.querySelector('h2');if(title&&!panel?.getAttribute('aria-labelledby')){title.id='active-dialog-title';panel?.setAttribute('aria-labelledby',title.id);}if(panel&&!panel.contains(document.activeElement))panel.querySelector<HTMLElement>('input:not([type="hidden"]):not(:disabled),textarea,select,button')?.focus();});
    const keydown=(event:KeyboardEvent)=>{
      const panel=document.querySelector<HTMLElement>(selector);if(!panel)return;
      if(event.key==='Escape'){event.preventDefault();close.current();}
      if(event.key==='Tab'){
        const fields=[...panel.querySelectorAll<HTMLElement>('button:not(:disabled),input:not([type="hidden"]):not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]')].filter(el=>el.offsetParent!==null);
        const first=fields[0],last=fields.at(-1);if(!first)return;
        if(event.shiftKey&&(document.activeElement===first||!panel.contains(document.activeElement))){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
      }
    };
    document.addEventListener('keydown',keydown);
    return()=>{cancelAnimationFrame(frame);document.removeEventListener('keydown',keydown);document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus();else document.querySelector<HTMLElement>('.nav-item.selected')?.focus();};
  },[active]);
}
type Question={title:string;message:string;confirmLabel:string;danger?:boolean};
export function useConfirmation(){
  const [question,setQuestion]=useState<Question|null>(null);const resolve=useRef<((answer:boolean)=>void)|null>(null);
  const finish=(answer:boolean)=>{resolve.current?.(answer);resolve.current=null;setQuestion(null);};
  const ask=(next:Question)=>new Promise<boolean>(done=>{resolve.current?.(false);resolve.current=done;setQuestion(next);});
  useModalAccessibility(!!question,()=>finish(false));
  const dialog=question&&<div className="modal-backdrop"><section className="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-description"><header><h2 id="confirm-title">{question.title}</h2><button className="close" aria-label="Close confirmation" onClick={()=>finish(false)}>×</button></header><div className="confirm-body"><p id="confirm-description">{question.message}</p></div><footer><button className="button subtle" onClick={()=>finish(false)}>Cancel</button><button className={'button '+(question.danger?'danger':'primary')} onClick={()=>finish(true)}>{question.confirmLabel}</button></footer></section></div>;
  return {ask,dialog};
}
