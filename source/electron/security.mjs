import { whatsappRecipient } from '../shared/phone.mjs';
export function whatsappUrl(raw) {
  if (typeof raw !== 'string' || raw.length > 4000) throw new Error('Invalid reminder link.');
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.hostname !== 'wa.me' || url.port || url.username || url.password || url.hash || !/^\/\d{7,15}$/.test(url.pathname) || [...url.searchParams.keys()].some(key => key !== 'text') || url.searchParams.getAll('text').length > 1) throw new Error('Only a member WhatsApp draft can be opened.');
  if(whatsappRecipient(url.pathname.slice(1))!==url.pathname.slice(1))throw new Error('Use a valid Indian mobile number with +91 for this reminder.');
  return url.toString();
}

export function trustedSender(event, contents, origin) {
  return !!contents && event.sender === contents && event.senderFrame === contents.mainFrame && event.senderFrame?.url === origin + '/';
}

export function pdfExportOptions(kind, label) {
  if (!['receipt', 'reports', 'attendance'].includes(kind) || typeof label !== 'string' || label.length > 256) {
    throw new Error('Invalid PDF export.');
  }
  const safeLabel = label.normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}-]+/gu, '-');
  const slug = Array.from(safeLabel).slice(0, 96).join('').replace(/^-+|-+$/g, '');
  return { filename: ['GymOS', kind, slug].filter(Boolean).join('-') + '.pdf', landscape: kind !== 'receipt' };
}

export function serviceEnvironment(source, values) {
  const result = { ...source };
  for (const name of Object.keys(result)) if (['NODE_OPTIONS', 'NODE_PATH', 'ELECTRON_RUN_AS_NODE', 'NODE_REPL_EXTERNAL_MODULE', 'NODE_V8_COVERAGE'].includes(name.toUpperCase())) delete result[name];
  return { ...result, ...values };
}
