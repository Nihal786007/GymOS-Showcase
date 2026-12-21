export const DEFAULT_PHONE_COUNTRY = Object.freeze({ iso: 'IN', callingCode: '91', nationalLength: 10 });
export const PHONE_ERROR = 'Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9. Add +91 only once.';
export function normalizeIndianPhone(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Enter the member’s 10-digit mobile number.');
  const raw=value.trim();
  if (!/^\+?[\d\s()-]+$/.test(raw)) throw new Error(PHONE_ERROR);
  let digits=raw.replace(/\D/g,'');
  if(raw.startsWith('+')) { if(!digits.startsWith('91')||digits.length!==12)throw new Error(PHONE_ERROR);digits=digits.slice(2); }
  else if(digits.length===14&&digits.startsWith('0091')) digits=digits.slice(4);
  else if(digits.length===12&&digits.startsWith('91')) digits=digits.slice(2);
  if(!/^[6-9]\d{9}$/.test(digits))throw new Error(PHONE_ERROR);
  return '+'+DEFAULT_PHONE_COUNTRY.callingCode+digits;
}
export function tryIndianPhone(value) { try { return normalizeIndianPhone(value); } catch { return undefined; } }
export function formatPhone(value='') { const normalized=tryIndianPhone(value);if(!normalized)return value||'—';const national=normalized.slice(3);return '+91 '+national.slice(0,5)+' '+national.slice(5); }
export function phoneForWrite(value,existing) { try{return normalizeIndianPhone(value);}catch(error){if(existing!==undefined&&value===existing)return existing;throw error;} }
export function whatsappRecipient(value) { return normalizeIndianPhone(value).slice(1); }
export function createWhatsAppUrl(value,text) { return 'https://wa.me/'+whatsappRecipient(value)+'?text='+encodeURIComponent(text); }
export function reviewPhoneNormalization(rows) {
  const groups=new Map();const review=[];
  for(const row of rows){const normalized=tryIndianPhone(row.phone);if(!normalized){review.push({id:row.id,reason:'Saved number needs manual review'});continue;}const group=groups.get(normalized)||[];group.push({...row,normalized});groups.set(normalized,group);}
  const updates=[];
  for(const group of groups.values()){if(group.length>1){for(const row of group)review.push({id:row.id,reason:'Multiple records share this number'});}else if(group[0].phone!==group[0].normalized)updates.push({id:group[0].id,before:group[0].phone,after:group[0].normalized});}
  return {updates,review};
}
