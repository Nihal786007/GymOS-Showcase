import type {GymDatabase} from './db.ts';
import {readSettings,saveSettings} from './settings.ts';
import {createBackup} from './backups.ts';
export const SETUP_STEPS=['welcome','gym','contact','owner','theme','plans','payments','dates','reminders','backup','review','complete'] as const;
function step(db:GymDatabase,value:string){
  if(!SETUP_STEPS.includes(value as typeof SETUP_STEPS[number]))throw new Error('Choose a valid setup step.');
  const row=db.prepare('SELECT profile_json FROM gym_settings WHERE id=1').get() as {profile_json:string};
  const profile=JSON.parse(row.profile_json);profile.onboarding_step=value;
  db.prepare('UPDATE gym_settings SET profile_json=? WHERE id=1').run(JSON.stringify(profile));
}
export function freshSetup(db:GymDatabase){if(db.prepare('SELECT 1 FROM owner_account WHERE id=1').get())throw new Error('An owner already exists. Sign in; saved setup cannot be reset.');return readSettings(db);}
export function saveSetupDraft(db:GymDatabase,input:Record<string,unknown>){
  freshSetup(db);const next=String(input.step??'welcome');
  if(!['welcome','gym','contact','owner'].includes(next))throw new Error('Create the owner account before continuing.');
  const fields=Object.fromEntries(['gym_name','tagline','logo_data_url','phone','whatsapp_phone','address','email'].filter(key=>input[key]!==undefined).map(key=>[key,input[key]]));
  db.transaction(()=>{saveSettings(db,fields);step(db,next);})();return freshSetup(db);
}
export function beginGuidedSetup(db:GymDatabase){step(db,'theme');}
export function advanceSetup(db:GymDatabase,input:Record<string,unknown>){
  const current=readSettings(db).onboarding_step;if(current==='complete')throw new Error('This gym is already set up. Use Settings for ordinary changes.');
  const next=String(input.step??'');
  if(!SETUP_STEPS.includes(next as typeof SETUP_STEPS[number])||next==='complete'||next==='owner'||SETUP_STEPS.indexOf(next as typeof SETUP_STEPS[number])>SETUP_STEPS.indexOf(current as typeof SETUP_STEPS[number])+(current==='contact'&&next==='theme'?2:1))throw new Error('Complete the current setup step first.');
  db.transaction(()=>{saveSettings(db,input);step(db,next);})();return readSettings(db);
}
export async function finishSetup(db:GymDatabase,backupAcknowledged:unknown){
  const settings=readSettings(db);
  if(settings.onboarding_step!=='review')throw new Error('Review the setup before finishing.');
  if(!settings.gym_name.trim()||settings.gym_name==='Your gym')throw new Error('Enter your gym name.');
  if(!db.prepare('SELECT 1 FROM plans WHERE active=1 AND archived_at IS NULL').get())throw new Error('Create at least one available membership plan.');
  if(backupAcknowledged!==true)throw new Error('Confirm that you understand how to keep a backup outside this laptop.');
  step(db,'complete');
  try{return {settings:readSettings(db),backup:await createBackup(db,'manual')};}
  catch(error){step(db,'review');throw error;}
}
