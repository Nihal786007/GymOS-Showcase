export const DEFAULT_PHONE_COUNTRY: Readonly<{iso:'IN';callingCode:'91';nationalLength:10}>;
export const PHONE_ERROR:string;
export function normalizeIndianPhone(value:string):string;
export function tryIndianPhone(value:unknown):string|undefined;
export function formatPhone(value?:string):string;
export function phoneForWrite(value:string,existing?:string):string;
export function whatsappRecipient(value:string):string;
export function createWhatsAppUrl(value:string,text:string):string;
export function reviewPhoneNormalization(rows:Array<{id:number;phone:string}>):{updates:Array<{id:number;before:string;after:string}>;review:Array<{id:number;reason:string}>};
