import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { RoomManager } from '../server/rooms';
import { createDeck } from '../shared/rules';
import type { Action } from '../shared/protocol';
import type { RoomView } from '../shared/types';
function setup() {
 let now=1000;
 const manager=new RoomManager({ now:()=>now, deck:createDeck, hakem:()=>0 });
 const host=manager.create('s0','Amin');
 const players=[host,...[1,2,3].map(i=>manager.join('s'+i,'Player '+i,host.credentials.code))];
 const view=(socket='s0')=>manager.views(host.credentials.code).find(v=>v.socketId===socket)!.state;
 const act=(socket:string,action:Action)=>manager.command(socket,{...action,revision:view(socket).revision,requestId:randomUUID()});
 const start=()=>{for(let i=0;i<4;i++)act('s'+i,{type:'ready',ready:true});act('s0',{type:'start'});};
 return {manager,players,view,act,start,setNow:(value:number)=>{now=value;}};
}
describe('Private multiplayer rooms',()=>{
 it('requires four ready connected people and restricts starting to the host',()=>{
  const s=setup(); expect(()=>s.act('s0',{type:'start'})).toThrow(/ready/i);
  for(let i=0;i<4;i++)s.act('s'+i,{type:'ready',ready:true});
  expect(()=>s.act('s1',{type:'start'})).toThrow(/host/i);
  expect(s.act('s0',{type:'start'}).game?.phase).toBe('trump');
 });
 it('blocks a fifth player and switching seats during play',()=>{
  const s=setup(); expect(()=>s.manager.join('s4','Extra',s.players[0].credentials.code)).toThrow(/full/i);

  s.start();expect(()=>s.act('s0',{type:'seat',seat:1})).toThrow(/lobby/i);
 });
 it('swaps occupied seats in a full lobby and requires everyone to accept the changed teams',()=>{
  const s=setup();
  for(let i=0;i<4;i++)s.act('s'+i,{type:'ready',ready:true});
  const swapped=s.act('s1',{type:'seat',seat:2});
  expect(swapped.selfSeat).toBe(2);
  expect(s.view('s2').selfSeat).toBe(1);
  expect([0,1,2,3].map(i=>s.view('s'+i).selfSeat)).toEqual([0,2,1,3]);
  expect(swapped.players.every(p=>!p.ready)).toBe(true);
  expect(()=>s.act('s0',{type:'start'})).toThrow(/ready/i);
  for(const i of [0,1,3])s.act('s'+i,{type:'ready',ready:true});
  expect(()=>s.act('s0',{type:'start'})).toThrow(/ready/i);
  s.act('s2',{type:'ready',ready:true});
  expect(s.act('s0',{type:'start'}).game?.phase).toBe('trump');
 });
 it('permits an empty-seat change and resets readiness because teams changed',()=>{
  const m=new RoomManager();const host=m.create('a','A');m.join('b','B',host.credentials.code);
  const state=()=>m.views(host.credentials.code).find(v=>v.socketId==='a')!.state;
  m.command('a',{type:'ready',ready:true,revision:state().revision,requestId:randomUUID()});
  const changed=m.command('a',{type:'seat',seat:3,revision:state().revision,requestId:randomUUID()});
  expect(changed.selfSeat).toBe(3);expect(changed.players.every(p=>!p.ready)).toBe(true);
 });
 it('never includes hidden hands, undealt deck, or session credentials in snapshots',()=>{
  const s=setup();s.start();
  expect(s.view().game?.hand).toHaveLength(5);
  expect(s.view('s1').game?.hand).toEqual([]);
  s.act('s0',{type:'trump',suit:'hearts'});
  for(let i=0;i<4;i++){
   const view=s.view('s'+i);expect(view.game?.hand).toHaveLength(13);
   expect(view.game).not.toHaveProperty('hands');expect(view.game).not.toHaveProperty('deck');
   const json=JSON.stringify(view); for(const player of s.players)expect(json).not.toContain(player.credentials.token);
   expect(view.game?.legalCardIds.length).toBe(i===0?13:0);
  }
 });
 it('rejects duplicate, stale, malformed and unauthenticated commands without changing state',()=>{
  const s=setup();s.start();
  const command={type:'trump',suit:'clubs',requestId:randomUUID(),revision:s.view().revision};
  s.manager.command('s0',command);
  const before=s.view();
  expect(()=>s.manager.command('s0',command)).toThrow(/duplicate/i);
  expect(()=>s.manager.command('s0',{...command,requestId:randomUUID()})).toThrow(/changed|stale/i);
  expect(()=>s.manager.command('s0',{type:'play',cardId:17})).toThrow(/invalid/i);
  expect(()=>s.manager.command('stranger',command)).toThrow(/join|session/i);
  expect(s.view()).toEqual(before);
 });
 it('pauses on disconnect and restores same private hand/seat using a secret token',()=>{
  const s=setup();s.start();s.act('s0',{type:'trump',suit:'hearts'});const old=s.view('s1');
  s.manager.disconnect('s1');
  expect(s.view().pausedUntil).toBe(121000);
  expect(()=>s.act('s0',{type:'play',cardId:s.view().game!.hand[0].id})).toThrow(/paused/i);
  expect(()=>s.manager.resume('evil',{...s.players[1].credentials,token:'0'.repeat(64)})).toThrow();
  s.setNow(60000);const resumed=s.manager.resume('s1new',s.players[1].credentials);
  expect(resumed.state.selfSeat).toBe(1);expect(resumed.state.game?.hand).toEqual(old.game?.hand);
  expect(s.view().pausedUntil).toBeNull();
 });
 it('does not extend the first missing player deadline when a second disconnects',()=>{
  const s=setup();s.start();s.manager.disconnect('s1');
  s.setNow(60000);s.manager.disconnect('s2');expect(s.view().pausedUntil).toBe(121000);
  s.manager.resume('s1new',s.players[1].credentials);expect(s.view().pausedUntil).toBe(180000);
 });
 it('expires at the deadline, ends without awarding points, frees missing seats, and invalidates tokens',()=>{
  const s=setup();s.start();s.manager.disconnect('s1');s.setNow(121000);s.manager.expire();
  expect(s.view().game).toBeNull();expect(s.view().endedReason).toMatch(/disconnect/i);
  expect(s.view().players).toHaveLength(3);
  expect(()=>s.manager.resume('back',s.players[1].credentials)).toThrow();
  expect(s.manager.join('replacement','New',s.players[0].credentials.code).state.selfSeat).toBe(1);
 });
 it('rejects resume after deadline even before scheduled cleanup',()=>{
  const s=setup();s.start();s.manager.disconnect('s1');s.setNow(121001);
  expect(()=>s.manager.resume('late',s.players[1].credentials)).toThrow();
 });
 it('transfers connection ownership, so old socket cannot act or disconnect the new seat',()=>{
  const s=setup();const result=s.manager.resume('new',s.players[0].credentials);
  expect(result.replacedSocketId).toBe('s0');
  expect(()=>s.manager.command('s0',{type:'ready',ready:true,requestId:randomUUID(),revision:result.state.revision})).toThrow();
  s.manager.disconnect('s0');expect(s.view('new').players.find(p=>p.id===result.state.selfId)?.connected).toBe(true);
 });
 it('explicit leave ends a running game, revokes the token and transfers host',()=>{
  const s=setup();s.start();s.manager.leave('s0');
  const state=s.view('s1');expect(state.game).toBeNull();expect(state.endedReason).toMatch(/left/i);
  expect(state.hostId).toBe(state.selfId);
  expect(()=>s.manager.resume('back',s.players[0].credentials)).toThrow();
 });
 it('completes a full match with legal moves and resets ready status for a rematch',()=>{
  const s=setup();s.start();let steps=0;
  while(s.view().game?.phase!=='matchEnd' && steps++<1200){
   const g=s.view().game!;
   if(g.phase==='trump') s.act('s'+g.hakem,{type:'trump',suit:'clubs'});
   else if(g.phase==='handEnd') s.act('s0',{type:'next'});
   else {
    const turn=s.view('s'+g.turn);const id=turn.game!.legalCardIds[0];expect(id).toBeTruthy();
    s.act('s'+g.turn,{type:'play',cardId:id});
   }
  }
  expect(steps).toBeLessThan(1200);
  expect(Math.max(...s.view().game!.scores)).toBeGreaterThanOrEqual(7);
  const reset=s.act('s0',{type:'rematch'});expect(reset.game).toBeNull();expect(reset.players.every(p=>!p.ready)).toBe(true);
 });
});
