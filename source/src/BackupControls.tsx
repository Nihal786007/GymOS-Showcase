import {useRef} from 'react';

export function BackupPicker({onRestore,disabled=false}:{onRestore:(file:File)=>void;disabled?:boolean}){
  const input=useRef<HTMLInputElement>(null);
  return <>
    <button type="button" className="button" disabled={disabled} onClick={()=>input.current?.click()}>Choose backup file</button>
    <input ref={input} type="file" hidden aria-label="GymOS backup file" accept=".sqlite,.db,application/octet-stream" onChange={event=>{
      const file=event.currentTarget.files?.[0];
      event.currentTarget.value='';
      if(file)onRestore(file);
    }}/>
  </>;
}
