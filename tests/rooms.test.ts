import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { RoomManager } from '../server/rooms';
import { createDeck } from '../shared/rules';
import type { Action } from '../shared/protocol';
import type { RoomView, RoomVisibility } from '../shared/types';
function setup(visibility: RoomVisibility = 'private') {
 let now=1000;
 const manager=new RoomManager({ now:()=>now, deck:createDeck, hakem:()=>0 });
 const host=manager.create('s0','Amin',visibility);
 const players=[host,...[1,2,3].map(i=>manager.join('s'+i,'Player '+i,host.credentials.code))];
 const view=(socket='s0')=>manager.views(host.credentials.code).find(v=>v.socketId===socket)!.state;
 const act=(socket:string,action:Action)=>manager.command(socket,{...action,revision:view(socket).revision,requestId:randomUUID()});
 const start=()=>{for(let i=0;i<4;i++)act('s'+i,{type:'ready',ready:true});act('s0',{type:'start'});};
 return {manager,players,view,act,start,setNow:(value:number)=>{now=value;}};
}

function finishMatch(s: ReturnType<typeof setup>) {
 let steps = 0;
 while (s.view().game?.phase !== 'matchEnd' && steps++ < 1200) {
  const game = s.view().game!;
  if (game.phase === 'trump') s.act(`s${game.hakem}`, { type: 'trump', suit: 'clubs' });
  else if (game.phase === 'handEnd') s.act('s0', { type: 'next' });
  else {
   const turn = s.view(`s${game.turn}`);
   s.act(`s${game.turn}`, { type: 'play', cardId: turn.game!.legalCardIds[0] });
  }
 }
 expect(steps).toBeLessThan(1200);
}
describe('Private multiplayer rooms',()=>{
 it('rejects a table nickname already in use regardless of case and surrounding whitespace',()=>{
  const manager=new RoomManager();
  const host=manager.create('s0','Amin');

  expect(()=>manager.join('s1',' AMIN ',host.credentials.code)).toThrow('That name is already in use at this table.');
  expect(manager.views(host.credentials.code)[0].state.players.map(player=>player.name)).toEqual(['Amin']);
  expect(manager.views(host.credentials.code)[0].state.revision).toBe(1);
 });
 it('allows a rejected joiner to retry with a unique nickname',()=>{
  const manager=new RoomManager();
  const host=manager.create('s0','Amin');
  expect(()=>manager.join('s1','amin',host.credentials.code)).toThrow();

  const joined=manager.join('s1','Friend',host.credentials.code);

  expect(joined.state.players.map(player=>player.name)).toEqual(['Amin','Friend']);
 });
 it('reserves a disconnected lobby nickname until its seat expires',()=>{
  let now=1_000;
  const manager=new RoomManager({now:()=>now});
  const host=manager.create('s0','Host');
  manager.join('s1','Friend',host.credentials.code);
  manager.disconnect('s1');

  expect(()=>manager.join('s2','FRIEND',host.credentials.code)).toThrow('That name is already in use at this table.');
  now=121_000;
  manager.expire();

  expect(manager.join('s2','FRIEND',host.credentials.code).state.players.map(player=>player.name)).toEqual(['Host','FRIEND']);
 });
 it('restores the existing player for a browser instead of issuing another seat',()=>{
  const manager=new RoomManager();
  const host=manager.create('first','Same person','private','browser-a');

  expect(()=>manager.join('second','Alias',host.credentials.code,'browser-a')).toThrow(/already has a seat/i);
  const restored=manager.resumeBrowser('second','browser-a');

  expect(restored?.state.selfId).toBe(host.state.selfId);
  expect(restored?.state.players).toHaveLength(1);
  expect(restored?.replacedSocketId).toBe('first');
  expect(JSON.stringify(restored?.state)).not.toContain('browser-a');
 });
 it('pauses the next play after a card is accepted',()=>{
  let now=1_000;
  const manager=new RoomManager({now:()=>now,deck:createDeck,hakem:()=>0,cardPauseMs:600,trickPauseMs:1_200});
  const host=manager.create('s0','Amin');
  for(let i=1;i<4;i++)manager.join('s'+i,'Player '+i,host.credentials.code);
  const view=(socket:string)=>manager.views(host.credentials.code).find(item=>item.socketId===socket)!.state;
  const act=(socket:string,action:Action)=>manager.command(socket,{...action,revision:view(socket).revision,requestId:randomUUID()});
  for(let i=0;i<4;i++)act('s'+i,{type:'ready',ready:true});
  act('s0',{type:'start'});act('s0',{type:'trump',suit:'clubs'});

  act('s0',{type:'play',cardId:view('s0').game!.legalCardIds[0]});

  expect(view('s1').playPaused).toBe(true);
  expect(()=>act('s1',{type:'play',cardId:view('s1').game!.hand[0].id})).toThrow(/brief pause/i);
  now=1_600;
  expect(manager.releasePlayPause(host.credentials.code)).toBe(true);
  expect(view('s1').playPaused).toBe(false);
  expect(()=>act('s1',{type:'play',cardId:view('s1').game!.legalCardIds[0]})).not.toThrow();
 });
 it('holds a completed trick for the longer reveal pause',()=>{
  let now=1_000;
  const manager=new RoomManager({now:()=>now,deck:createDeck,hakem:()=>0,cardPauseMs:600,trickPauseMs:1_200});
  const host=manager.create('s0','Amin');
  for(let i=1;i<4;i++)manager.join('s'+i,'Player '+i,host.credentials.code);
  const view=(socket:string)=>manager.views(host.credentials.code).find(item=>item.socketId===socket)!.state;
  const act=(socket:string,action:Action)=>manager.command(socket,{...action,revision:view(socket).revision,requestId:randomUUID()});
  for(let i=0;i<4;i++)act('s'+i,{type:'ready',ready:true});
  act('s0',{type:'start'});act('s0',{type:'trump',suit:'clubs'});
  for(let seat=0;seat<3;seat++){
   act('s'+seat,{type:'play',cardId:view('s'+seat).game!.legalCardIds[0]});
   now+=600;expect(manager.releasePlayPause(host.credentials.code)).toBe(true);
  }

  act('s3',{type:'play',cardId:view('s3').game!.legalCardIds[0]});

  expect(view('s0').game!.trick).toEqual([]);
  expect(view('s0').game!.lastTrick?.plays).toHaveLength(4);
  expect(view('s0').playPaused).toBe(true);
  now+=1_199;expect(manager.releasePlayPause(host.credentials.code)).toBe(false);
  now+=1;expect(manager.releasePlayPause(host.credentials.code)).toBe(true);
  expect(view('s0').playPaused).toBe(false);
 });
 it('lists only joinable public lobbies without exposing member or game state', () => {
  const manager = new RoomManager();
  const privateRoom = manager.create('private', 'Private Host');
  const publicRoom = manager.create('public', 'Public Host', 'public');
  manager.join('guest', 'Guest', publicRoom.credentials.code);

  expect(manager.publicTables()).toEqual([{
   code: publicRoom.credentials.code,
   hostName: 'Public Host',
   occupiedSeats: 2,
   reconnectingSeats: 0,
  }]);
  expect(JSON.stringify(manager.publicTables())).not.toContain(privateRoom.credentials.code);
  expect(JSON.stringify(manager.publicTables())).not.toContain(publicRoom.credentials.token);
  expect(manager.views(publicRoom.credentials.code)[0].state.visibility).toBe('public');
 });
 it('sorts fuller public tables first and reserves disconnected lobby seats', () => {
  let now = 1_000;
  const manager = new RoomManager({ now: () => now });
  const first = manager.create('a', 'A', 'public');
  const second = manager.create('b', 'B', 'public');
  manager.join('b2', 'B2', second.credentials.code);
  manager.disconnect('b2');

  expect(manager.publicTables().map((table) => [table.code, table.occupiedSeats, table.reconnectingSeats]))
   .toEqual([[second.credentials.code, 2, 1], [first.credentials.code, 1, 0]]);
  manager.disconnect('b');
  expect(manager.publicTables().map((table) => table.code)).not.toContain(second.credentials.code);
  now = 121_000;
  manager.expire();
  expect(manager.publicTables().map((table) => table.code)).not.toContain(second.credentials.code);
 });
 it('removes full and started rooms and restores a public lobby after rematch', () => {
  const manager = new RoomManager({ deck: createDeck, hakem: () => 0 });
  const host = manager.create('s0', 'Host', 'public');
  for (let index = 1; index < 4; index += 1) manager.join(`s${index}`, `P${index}`, host.credentials.code);
  expect(manager.publicTables()).toEqual([]);

  const view = (socketId: string) => manager.views(host.credentials.code).find((item) => item.socketId === socketId)!.state;
  const act = (socketId: string, action: Action) => manager.command(socketId, {
   ...action, revision: view(socketId).revision, requestId: randomUUID(),
  });
  for (let index = 0; index < 4; index += 1) act(`s${index}`, { type: 'ready', ready: true });
  act('s0', { type: 'start' });
  expect(manager.publicTables()).toEqual([]);
 });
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
 it('expires at the deadline, keeps scores, replaces the seat, and invalidates tokens',()=>{
  const s=setup();s.start();s.manager.disconnect('s1');s.setNow(121000);s.manager.expire();
  expect(s.view().game?.scores).toEqual([0,0]);expect(s.view().endedReason).toBeNull();
  expect(s.view().players).toHaveLength(4);
  expect(()=>s.manager.resume('back',s.players[1].credentials)).toThrow();
  expect(()=>s.manager.join('replacement','New',s.players[0].credentials.code)).toThrow(/started/i);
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
 it('explicit leave preserves a running game, revokes the token and transfers host',()=>{
  const s=setup();s.start();s.manager.leave('s0');
  const state=s.view('s1');expect(state.game).not.toBeNull();expect(state.endedReason).toBeNull();
  expect(state.hostId).toBe(state.selfId);
  expect(()=>s.manager.resume('back',s.players[0].credentials)).toThrow();
 });
 it('completes a full match with legal moves and resets ready status for a rematch',()=>{
  const s=setup();s.start();finishMatch(s);
  expect(Math.max(...s.view().game!.scores)).toBeGreaterThanOrEqual(7);
  const reset=s.act('s0',{type:'rematch'});expect(reset.game).toBeNull();expect(reset.players.every(p=>!p.ready)).toBe(true);
 });
 it('reopens a public table only after the host returns a completed match to the lobby', () => {
  const s = setup('public');
  s.start();
  finishMatch(s);
  expect(s.manager.publicTables()).toEqual([]);
  s.act('s0', { type: 'rematch' });
  expect(s.manager.publicTables()).toEqual([]);
  s.manager.leave('s3');
  expect(s.manager.publicTables()).toEqual([{
   code: s.players[0].credentials.code,
   hostName: 'Amin',
   occupiedSeats: 3,
   reconnectingSeats: 0,
  }]);
 });
});
