import path from 'node:path';
export function profileDirectory(base,id=''){if(!id||id==='default')return base;if(!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id))throw new Error('Use a workspace ID with lowercase letters, numbers and hyphens (up to 48 characters).');return path.join(base,'profiles',id);}

export function defaultWorkspaceDatabasePath(env=process.env){const root=env.APPDATA||path.join(env.USERPROFILE||process.cwd(),'AppData','Roaming');return path.join(profileDirectory(path.join(root,'MM Builds Manager'),env.GYMOS_PROFILE_ID),'gymos.sqlite');}
export function workspaceTag(file){const resolved=path.resolve(file);return process.platform==='win32'?resolved.toLowerCase():resolved;}
