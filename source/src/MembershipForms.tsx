import {useState} from 'react';
import {businessDate,formatBusinessDate} from '../shared/business.ts';
import {calculatedExpiry,calculatedDue,availableOffers} from '../shared/subscription-form.ts';
import {discountAmount,durationLabel,type CatalogPlan,type Offer} from '../shared/membership.ts';
import {parseRupees} from '../shared/money.ts';
import {useBrand,useMoney} from './branding.tsx';
import {MoneyInput} from './ui.tsx';

type FormProps={busy:boolean;error:string;onClose:()=>void;onSubmit:(data:FormData)=>void};
export function PlanModal({plan,busy,error,onClose,onSubmit}:FormProps&{plan?:CatalogPlan}){
  const {brand}=useBrand();const [durationUnit,setDurationUnit]=useState(plan?.duration_unit??'days');
  return <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true"><header><h2>{plan?'Update plan':'Create a membership plan'}</h2><button type="button" className="close" aria-label="Close dialog" onClick={onClose}>×</button></header>
    <form onSubmit={e=>{e.preventDefault();onSubmit(new FormData(e.currentTarget));}}><div className="form-grid">
      <label>Plan name<input name="name" required maxLength={100} defaultValue={plan?.name}/></label>
      <label>Duration<input name="durationValue" type="number" min="1" max={durationUnit==='days'?3650:durationUnit==='months'?120:10} required defaultValue={plan?.duration_value??30}/></label>
      <label>Duration unit<select name="durationUnit" value={durationUnit} onChange={e=>setDurationUnit(e.target.value as typeof durationUnit)}><option value="days">Exact days</option><option value="months">Calendar months</option><option value="years">Calendar years</option></select></label>
      <label>Membership fee ({brand.currency})<MoneyInput name="fee" min="0" step="0.01" required defaultValue={plan?plan.fee_paise/100:''}/></label>
      <label>Joining fee ({brand.currency})<MoneyInput name="joiningFee" min="0" step="0.01" required defaultValue={(plan?.joining_fee_paise??0)/100}/></label>
      <label className="span-2">Description<textarea name="description" defaultValue={plan?.description} maxLength={1000}/></label>
    </div><p className="hint">Days are exact. Calendar periods end the day before the next anniversary, clamped to the last valid day of the target month. Maximum: 3,650 days, 120 months or 10 years. Plan edits affect future assignments only.</p>{error&&<div className="form-error" role="alert">{error}</div>}<footer><button type="button" className="button subtle" onClick={onClose}>Cancel</button><button disabled={busy} className="button primary">{busy?'Saving…':'Save plan'}</button></footer></form>
  </section></div>;
}

type MemberChoice={id:number;member_code:string;full_name:string;expiry_date?:string;plan_name?:string;membership_state?:string;renewal_start_date?:string};
export function SubscriptionModal({member,plans,offers,isRenewal,busy,error,onClose,onSubmit}:FormProps&{member?:MemberChoice;plans:CatalogPlan[];offers:Offer[];isRenewal:boolean}){
  const {brand}=useBrand(),money=useMoney(),today=businessDate(brand.timezone);
  const available=plans.filter(p=>p.active&&!p.archived_at);
  const initialStart=member?.renewal_start_date??today;
  const [requestKey]=useState(()=>crypto.randomUUID());
  const [planId,setPlanId]=useState(available[0]?String(available[0].id):'custom');
  const selected=available.find(p=>String(p.id)===planId);
  const [start,setStart]=useState(initialStart),[due,setDue]=useState(()=>calculatedDue(initialStart,Number(brand.due_offset_days))),[dueEdited,setDueEdited]=useState(false);
  const [customUnit,setCustomUnit]=useState<'days'|'months'|'years'>('days'),[customDuration,setCustomDuration]=useState(30);
  const expiryFor=(date:string,plan:CatalogPlan|null|undefined=selected)=>calculatedExpiry(date,plan?.duration_unit??customUnit,plan?.duration_value??customDuration);
  const [overrideReason,setOverrideReason]=useState('');
  const [expiry,setExpiry]=useState(()=>expiryFor(initialStart));
  const [customName,setCustomName]=useState('');
  const [customFee,setCustomFee]=useState('0'),[customDiscount,setCustomDiscount]=useState('0');
  const [joining,setJoining]=useState(!isRenewal),[ids,setIds]=useState<number[]>([]);
  const [confirmed,setConfirmed]=useState(false);
  let fee=selected?.fee_paise??0,discount=0,moneyError='';
  try{if(!selected)fee=parseRupees(customFee);discount=parseRupees(customDiscount);}catch(e){moneyError=(e as Error).message;}
  const joiningFee=joining?(selected?.joining_fee_paise??0):0,gross=fee+joiningFee;
  const applicable=availableOffers(offers,today,selected?.id,isRenewal);
  const chosen=applicable.filter(o=>ids.includes(o.id));
  const offerDiscount=chosen.reduce((sum,o)=>sum+discountAmount(gross,o),0),totalDiscount=offerDiscount+discount,payable=gross-totalDiscount;
  const invalidCombination=(chosen.length>1||discount>0)&&chosen.some(o=>!o.combinable);
  return <div className="modal-backdrop"><section className="modal subscription-dialog" role="dialog" aria-modal="true" aria-labelledby="subscription-dialog-title"><header><div><h2 id="subscription-dialog-title">{isRenewal?'Renew / change membership':'Assign a membership'}</h2><small>{member?.member_code} · {member?.full_name}</small></div><button type="button" className="close" aria-label="Close dialog" onClick={onClose}>×</button></header>
    <form onSubmit={e=>{e.preventDefault();onSubmit(new FormData(e.currentTarget));}}><input name="requestKey" type="hidden" value={requestKey}/><div className="charge-layout"><div className="form-grid">
      <label>Membership plan<select name="planId" value={planId} onChange={e=>{const value=e.target.value,p=available.find(x=>String(x.id)===value);setPlanId(value);setExpiry(expiryFor(start,p??null));setOverrideReason('');setCustomDiscount('0');setIds([]);setConfirmed(false);}}>{available.map(p=><option key={p.id} value={p.id}>{p.name} · {money(p.fee_paise)}</option>)}<option value="custom">Custom plan</option></select></label>
      {!selected&&<><label>Custom plan name<input name="customName" required maxLength={100} value={customName} onChange={e=>setCustomName(e.target.value)}/></label><label>Custom duration<input type="number" min="1" max={customUnit==='days'?3650:customUnit==='months'?120:10} required value={customDuration} onChange={e=>{const value=Number(e.target.value);setCustomDuration(value);setExpiry(calculatedExpiry(start,customUnit,value));setOverrideReason('');}}/></label><label>Custom duration unit<select value={customUnit} onChange={e=>{const value=e.target.value as typeof customUnit;setCustomUnit(value);setExpiry(calculatedExpiry(start,value,customDuration));setOverrideReason('');}}><option value="days">Exact days</option><option value="months">Calendar months</option><option value="years">Calendar years</option></select></label></>}
      <label>Membership starts<input name="startDate" type="date" value={start} required onInput={e=>{const value=e.currentTarget.value;setStart(value);setExpiry(expiryFor(value));setOverrideReason('');if(!dueEdited)setDue(calculatedDue(value,Number(brand.due_offset_days)));}}/></label>
      <label>Membership expires<input name="expiryDate" type="date" value={expiry} min={start} required onInput={e=>setExpiry(e.currentTarget.value)}/></label>
      <label>Payment due date<input name="billingDueDate" type="date" value={due} required onInput={e=>{setDue(e.currentTarget.value);setDueEdited(true);}}/></label>
      {dueEdited&&<button type="button" className="button subtle due-reset" onClick={()=>{setDueEdited(false);setDue(calculatedDue(start,Number(brand.due_offset_days)));}}>Use default due date</button>}<label>Membership fee ({brand.currency})<MoneyInput name="fee" min="0" step="0.01" required readOnly={!!selected} value={selected?selected.fee_paise/100:customFee} onChange={e=>setCustomFee(e.target.value)}/></label>
      {!!selected?.joining_fee_paise&&<label className="consent-check span-2"><input name="includeJoiningFee" type="checkbox" checked={joining} onChange={e=>setJoining(e.target.checked)}/><span>Include joining fee {money(selected.joining_fee_paise)}<small>Normally applies on first assignment; review for renewals.</small></span></label>}
      {!selected?.joining_fee_paise&&<input type="hidden" name="includeJoiningFee" value="off"/>}
      <label>Custom discount ({brand.currency})<MoneyInput name="discount" value={customDiscount} min="0" step="0.01" onChange={e=>setCustomDiscount(e.target.value)}/></label>
      {discount>0&&<label>Custom discount reason<input name="discountReason" required maxLength={500}/></label>}
      <fieldset className="span-2 offer-options"><legend>Available offers</legend>{applicable.length?applicable.map(o=><label className="consent-check" key={o.id}><input type="checkbox" name="offerId" value={o.id} checked={ids.includes(o.id)} onChange={e=>{setIds(e.target.checked?[...ids,o.id]:ids.filter(id=>id!==o.id));setConfirmed(false);}}/><span><b>{o.name}</b><small>{o.kind==='percent'?`${o.value/100}%`:money(o.value)} · {o.eligibility}{!o.combinable?' · Cannot combine':''}</small></span></label>):<p>No active eligible offers for this plan today.</p>}</fieldset>
      {!!ids.length&&<label className="consent-check span-2"><input name="eligibilityConfirmed" type="checkbox" checked={confirmed} required onChange={e=>setConfirmed(e.target.checked)}/><span>I have checked that this member meets every selected offer’s eligibility rules.</span></label>}
    </div><section className="quote-summary" aria-live="polite"><h3>Charge preview</h3><b>{selected?.name||customName||'Custom plan'} · {selected?durationLabel(selected):`${customDuration} ${customUnit}`}</b><p>{formatBusinessDate(start)} — {formatBusinessDate(expiry)} (both dates included)</p><dl><dt>Membership fee</dt><dd>{money(fee)}</dd><dt>Joining fee</dt><dd>{money(joiningFee)}</dd><dt>Original price</dt><dd>{money(gross)}</dd><dt>Discount</dt><dd>{money(totalDiscount)}</dd><dt>Total payable</dt><dd className="subscription-total">{money(Math.max(0,payable))}</dd><dt>Paid now</dt><dd>{money(0)}</dd><dt>Outstanding after creation</dt><dd>{money(Math.max(0,payable))}</dd><dt>Payment due</dt><dd>{formatBusinessDate(due)}</dd></dl><small>After saving the membership, record any money received in Payments.</small></section></div>
    <input type="hidden" name="expectedPayablePaise" value={payable}/><input type="hidden" name="catalogDurationUnit" value={selected?.duration_unit??''}/><input type="hidden" name="catalogDurationValue" value={selected?.duration_value??''}/>{expiry!==expiryFor(start)&&<label className="date-override">Reason for manual expiry adjustment<input name="dateOverrideReason" required maxLength={500} value={overrideReason} onChange={e=>setOverrideReason(e.target.value)}/></label>}
    <p className="hint">Changing plans resets selected offers and custom discount. Changing the start date updates the due date until you edit it separately. Pauses do not extend expiry automatically.</p>
    {moneyError&&<div className="form-error" role="alert">{moneyError}</div>}{(payable<0||invalidCombination)&&<div role="alert" className="form-error">{invalidCombination?'These offers cannot be combined with another discount.':'Discounts exceed the original price.'}</div>}{error&&<div role="alert" className="form-error">{error}</div>}
    <footer><button type="button" className="button subtle" onClick={onClose}>Cancel</button><button className="button primary" disabled={!member||busy||!!moneyError||!start||!expiry||!due||payable<0||invalidCombination}>{busy?'Saving…':'Save membership and charge'}</button></footer></form>
  </section></div>;
}
