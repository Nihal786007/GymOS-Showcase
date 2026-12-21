import assert from 'node:assert/strict';
import test from 'node:test';
import { pdfExportOptions, whatsappUrl, trustedSender, serviceEnvironment } from './security.mjs';

test('PDF exports accept only known document kinds and turn labels into filenames',()=>{
  assert.deepEqual(pdfExportOptions('receipt','../Example Gym: 45'),{filename:'GymOS-receipt-Example-Gym-45.pdf',landscape:false});
  assert.deepEqual(pdfExportOptions('attendance',''),{filename:'GymOS-attendance.pdf',landscape:true});
  assert.equal(pdfExportOptions('reports','ಮೈಸೂರು Gym').filename,'GymOS-reports-ಮೈಸೂರು-Gym.pdf');
  assert.equal(pdfExportOptions('reports','x'.repeat(200)).filename.length,114);
  assert.throws(()=>pdfExportOptions('settings','gym'));
  assert.throws(()=>pdfExportOptions('reports',{path:'private.pdf'}));
  assert.throws(()=>pdfExportOptions('reports','x'.repeat(257)));
});

test('WhatsApp bridge permits only a phone-number draft URL',()=>{
  assert.equal(whatsappUrl('https://wa.me/919000012345?text=Fee%20reminder'),'https://wa.me/919000012345?text=Fee%20reminder');
  for(const url of ['https://wa.me/9876543210?text=x','https://wa.me/91919876543210?text=x','https://wa.me/15551234567?text=x','file:///C:/Windows/System32/cmd.exe','https://wa.me.evil.test/919000012345','https://wa.me@evil.test/919000012345','https://user:pass@wa.me/919000012345','https://wa.me:444/919000012345','https://wa.me/redirect','https://wa.me/919000012345?next=bad','https://wa.me/919000012345?text=x&text=y','https://wa.me/919000012345#x'])assert.throws(()=>whatsappUrl(url));
});
test('IPC accepts only the expected app main frame',()=>{
  const frame={url:'http://127.0.0.1:45000/'};const contents={mainFrame:frame};
  assert.equal(trustedSender({sender:contents,senderFrame:frame},contents,'http://127.0.0.1:45000'),true);
  assert.equal(trustedSender({sender:{},senderFrame:frame},contents,'http://127.0.0.1:45000'),false);
  assert.equal(trustedSender({sender:contents,senderFrame:{url:frame.url}},contents,'http://127.0.0.1:45000'),false);
  assert.equal(trustedSender({sender:contents,senderFrame:frame},contents,'http://127.0.0.1:45001'),false);
});
test('service cannot inherit Node code-injection options',()=>{
  const clean=serviceEnvironment({NODE_OPTIONS:'--require evil.js',Node_Path:'evil',ELECTRON_RUN_AS_NODE:'1',PATH:'system'},{NODE_PATH:'bundled-modules'});
  assert.deepEqual(clean,{PATH:'system',NODE_PATH:'bundled-modules'});
});
