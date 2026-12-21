import {mkdtemp,rename,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';

export async function savePdfFile(destination,pdf){
  const folder=await mkdtemp(path.join(path.dirname(destination),'.gymos-pdf-'));
  const staged=path.join(folder,'document.pdf');
  try{
    await writeFile(staged,pdf,{flag:'wx',flush:true,mode:0o600});
    await rename(staged,destination);
  }finally{
    await rm(folder,{recursive:true,force:true});
  }
}
