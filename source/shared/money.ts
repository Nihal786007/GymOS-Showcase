export function formatINR(paise=0):string {
  if(!Number.isSafeInteger(paise))throw new Error('Money must be a safe whole number of paise.');
  const fractional=paise%100!==0;
  return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:fractional?2:0,maximumFractionDigits:fractional?2:0}).format(paise/100);
}
export function parseRupees(value:string):number {
  const input=value.trim().replace(/^₹\s*/,'');
  if(!/^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(input))throw new Error('Enter an amount in rupees, such as 1,500 or 1,500.50, with no more than two decimal places.');
  const [whole,fraction='']=input.replaceAll(',','').split('.');
  const paise=BigInt(whole!)*100n+BigInt(fraction.padEnd(2,'0'));
  if(paise>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('This amount is too large. Check the amount and try again.');
  return Number(paise);
}
