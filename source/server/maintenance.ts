// Shared by the HTTP guard and restore workflow. The lock begins synchronously,
// before an asynchronous safety backup yields control to another request.
export class MaintenanceGate {
  busy=false;
  async run<T>(work:()=>Promise<T>){
    if(this.busy)throw new Error('A restoration is already running.');
    this.busy=true;
    try{return await work();}finally{this.busy=false;}
  }
}
