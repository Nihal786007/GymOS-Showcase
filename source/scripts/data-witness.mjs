import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFingerprint, compareWitness } from './data-witness-lib.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const version=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8')).version;
const mode=process.argv[2];
if(!['record','verify'].includes(mode))throw new Error('Choose record or verify. These commands only read existing business records.');
const file=path.resolve(process.argv[3]||path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local'),'MM Builds Manager Preview','gymos-test.sqlite'));
const reportPath=path.resolve(process.argv[4]||path.join(root,'qa',`preview-reboot-baseline-${version}.json`));
const installed=process.argv[5]==='installed';
const scope=installed?'Installed-app isolated QA database on this laptop. OS boot is inferred from uptime; this does not prove another computer or a successful post-reboot GUI login.':'Source-preview database on this laptop, not a packaged installer reboot test. OS boot is inferred from uptime, not a signed attestation.';
const current={database:file,observedAt:Date.now(),uptimeSeconds:os.uptime(),fingerprint:readFingerprint(file)};
if(mode==='record'){
  await fs.mkdir(path.dirname(reportPath),{recursive:true});
  try{await fs.access(reportPath);throw new Error('A baseline already exists. Keep it until the check is complete; use a new report path for a new test.');}catch(error){if(error.code!=='ENOENT')throw error;}
  await fs.writeFile(reportPath,JSON.stringify(current,null,2)+'\n',{flag:'wx'});
  console.log('BASELINE SAVED. No business records were changed.');
  console.log('Database: '+file);console.log('Report: '+reportPath);
  for(const [table,data] of Object.entries(current.fingerprint.tables))console.log(table+': '+data.rows+' rows');
  console.log(installed?'Save other work, restart Windows yourself, open OPEN-INSTALLED-QA.bat, then run VERIFY-INSTALLED-AFTER-RESTART.bat before entering new test records.':'Save other work, restart Windows yourself when convenient, reopen the same preview, then run VERIFY-PREVIEW-AFTER-RESTART.bat before making new test edits.');
}else{
  const before=JSON.parse(await fs.readFile(reportPath,'utf8'));
  if(before.database!==file)throw new Error('This baseline belongs to a different database. Nothing was changed.');
  const verdict=compareWitness(before,current);
  const output=reportPath.replace(/\.json$/i,'')+'-result.json';
  await fs.writeFile(output,JSON.stringify({scope,...verdict,beforeObservedAt:before.observedAt,after:current},null,2)+'\n');
  console.log(verdict.status+': '+verdict.reason);console.log('Result: '+output);
  if(verdict.status!=='PASS')process.exitCode=2;
}
