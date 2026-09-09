import type { RoomManager } from './rooms';

/** Releases server-authoritative pauses between accepted card plays. */
export class PlayPacingRunner {
 private pending=new Map<string,{deadline:number;timer:ReturnType<typeof setTimeout>}>();
 private closed=false;
 constructor(private manager:RoomManager,private publish:(code:string)=>void) {}
 update(code:string):void {
  if(this.closed)return;
  const pause=this.manager.playPause(code);
  const pending=this.pending.get(code);
  if(pause && pending?.deadline===pause.deadline)return;
  if(pending){clearTimeout(pending.timer);this.pending.delete(code);}
  if(!pause)return;
  const timer=setTimeout(()=>{
   this.pending.delete(code);
   if(this.manager.releasePlayPause(code,pause.deadline))this.publish(code);
   else this.update(code);
  },pause.remainingMs);
  timer.unref();
  this.pending.set(code,{deadline:pause.deadline,timer});
 }
 close():void {
  this.closed=true;
  for(const {timer} of this.pending.values())clearTimeout(timer);
  this.pending.clear();
 }
}
