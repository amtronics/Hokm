import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { io, type Socket } from 'socket.io-client';
import { randomUUID } from 'node:crypto';
import { createHokmServer } from '../server/index';
import type { AddressInfo } from 'node:net';
import type { Reply, Action } from '../shared/protocol';
import type { RoomView } from '../shared/types';
let app:ReturnType<typeof createHokmServer>;let url:string;let clients:Socket[]=[];
beforeEach(async()=>{app=createHokmServer();await new Promise<void>(resolve=>app.server.listen(0,'127.0.0.1',resolve));url='http://127.0.0.1:'+(app.server.address() as AddressInfo).port;});
afterEach(async()=>{clients.forEach(s=>s.disconnect());clients=[];await app.close();});
async function connect(headers?:Record<string,string>) {
 const socket=io(url,{transports:['websocket'],reconnection:false,autoConnect:false,extraHeaders:headers});clients.push(socket);
 await new Promise<void>((resolve,reject)=>{socket.once('connect',resolve);socket.once('connect_error',reject);socket.connect();});return socket;
}
async function emit(socket:Socket,event:string,input?:unknown):Promise<Extract<Reply,{ok:true}>>{
 const reply:Reply=await socket.timeout(3000).emitWithAck(event,input);
 if(!reply.ok)throw new Error(reply.error);return reply;
}
describe('Real Socket.IO boundary',()=>{
 it('serves a health endpoint',async()=>{const response=await fetch(url+'/health');expect(response.status).toBe(200);expect(await response.json()).toEqual({ok:true});});
 it('rejects a foreign browser origin',async()=>{
  await expect(connect({Origin:'https://unrelated.example'})).rejects.toThrow();
 });
 it('delivers personalized state to four people and recovers a disconnected seat',async()=>{
  const sockets=await Promise.all([0,1,2,3].map(()=>connect()));
  const latest: (RoomView|undefined)[]=[];
  sockets.forEach((socket,i)=>socket.on('state',(state:RoomView)=>{latest[i]=state;}));
  const host=await emit(sockets[0],'create',{name:'Amin'});
  const credentials=[host.credentials!];
  let revision=host.state!.revision;
  for(let i=1;i<4;i++){const joined=await emit(sockets[i],'join',{name:'Player '+i,code:host.credentials!.code});credentials.push(joined.credentials!);revision=joined.state!.revision;}
  async function act(i:number,action:Action) {const result=await emit(sockets[i],'command',{...action,requestId:randomUUID(),revision});revision=result.state!.revision;return result.state!;}
  for(let i=0;i<4;i++)await act(i,{type:'ready',ready:true});
  const started=await act(0,{type:'start'});
  await act(started.game!.hakem,{type:'trump',suit:'hearts'});
  await vi.waitFor(()=>{expect(latest.every(s=>s?.revision===revision)).toBe(true);expect(latest).toHaveLength(4);});
  for(let i=0;i<4;i++){
   expect(latest[i]!.game!.hand).toHaveLength(13);
   expect(latest[i]!.game).not.toHaveProperty('hands');expect(latest[i]!.game).not.toHaveProperty('deck');
   for(const credential of credentials)expect(JSON.stringify(latest[i])).not.toContain(credential.token);
  }
  const actor=started.game!.turn;
  const afterPlay=await act(actor,{type:'play',cardId:latest[actor]!.game!.legalCardIds[0]});
  expect(afterPlay.game!.trick).toHaveLength(1);
  const beforeDisconnect=latest[1]!.game!.hand;
  sockets[1].disconnect();
  await vi.waitFor(()=>expect(latest[0]!.pausedUntil).not.toBeNull());
  const back=await connect();const resumed=await emit(back,'resume',credentials[1]);
  expect(resumed.state!.game!.hand).toEqual(beforeDisconnect);expect(resumed.state!.selfSeat).toBe(1);expect(resumed.state!.pausedUntil).toBeNull();
  const invalid:Reply=await back.timeout(3000).emitWithAck('command',{type:'play',cardId:99});
  expect(invalid.ok).toBe(false);
 });
 it('requires a valid session and rejects malformed room names without creating a room',async()=>{
  const socket=await connect();
  const invalid:Reply=await socket.timeout(3000).emitWithAck('create',{name:' '});expect(invalid.ok).toBe(false);
  const unauthorized:Reply=await socket.timeout(3000).emitWithAck('command',{type:'start',revision:0,requestId:randomUUID()});expect(unauthorized.ok).toBe(false);
  expect((await emit(socket,'create',{name:'Valid'})).state?.players).toHaveLength(1);
 });
});

it('publishes automatic bot turns to a human without exposing bot hands or allowing impersonation', async () => {
 const socket=await connect();
 let latest:RoomView|undefined;
 socket.on('state',(state:RoomView)=>{latest=state;});
 const host=await emit(socket,'create',{name:'Host'});
 let revision=host.state!.revision;
 const ready=await emit(socket,'command',{type:'ready',ready:true,revision,requestId:randomUUID()});revision=ready.state!.revision;
 const start=await emit(socket,'command',{type:'start',withBots:true,revision,requestId:randomUUID()});
 if(start.state!.game!.hakem===0) await emit(socket,'command',{type:'trump',suit:'clubs',revision:start.state!.revision,requestId:randomUUID()});
 await vi.waitFor(()=>expect(latest?.game?.phase).toBe('playing'),{timeout:5000});
 if(latest!.game!.turn===0) await emit(socket,'command',{type:'play',cardId:latest!.game!.legalCardIds[0],revision:latest!.revision,requestId:randomUUID()});
 await vi.waitFor(async()=>{
  if(latest!.game!.turn===0 && !latest!.game!.lastTrick) await emit(socket,'command',{type:'play',cardId:latest!.game!.legalCardIds[0],revision:latest!.revision,requestId:randomUUID()});
  expect(latest?.game?.lastTrick).not.toBeNull();
 },{timeout:5000});
 expect(latest!.players.filter(p=>p.kind==='bot')).toHaveLength(3);
 expect(latest!.game).not.toHaveProperty('hands');expect(latest!.game).not.toHaveProperty('deck');
 const bot=latest!.players.find(p=>p.kind==='bot')!;
 const forged:Reply=await socket.timeout(3000).emitWithAck('command',{type:'play',cardId:'clubs-2',botId:bot.id,revision:latest!.revision,requestId:randomUUID()});
 expect(forged.ok).toBe(false);
});
