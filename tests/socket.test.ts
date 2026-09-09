import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { io, type Socket } from 'socket.io-client';
import { randomUUID } from 'node:crypto';
import { createHokmServer } from '../server/index';
import type { AddressInfo } from 'node:net';
import type { Reply, Action, TablesReply } from '../shared/protocol';
import type { PublicTableSummary, RoomView } from '../shared/types';
let app:ReturnType<typeof createHokmServer>;let url:string;let clients:Socket[]=[];
beforeEach(async()=>{app=createHokmServer({botDelayMs:1,cardPauseMs:0,trickPauseMs:0});await new Promise<void>(resolve=>app.server.listen(0,'127.0.0.1',resolve));url='http://127.0.0.1:'+(app.server.address() as AddressInfo).port;});
afterEach(async()=>{clients.forEach(s=>s.disconnect());clients=[];await app.close();vi.restoreAllMocks();});
async function issueBrowserCookie() {
 const response=await fetch(`${url}/socket.io/?EIO=4&transport=polling&t=${randomUUID()}`);
 await response.text();
 const cookie=response.headers.get('set-cookie')?.match(/hokm-browser=[a-f0-9]{64}\.[a-f0-9]{64}/)?.[0];
 if(!cookie)throw new Error('Socket.IO handshake did not issue a browser cookie.');
 return cookie;
}
async function connect(headers?:Record<string,string>,withBrowserCookie=true) {
 const extraHeaders=withBrowserCookie ? {Cookie:await issueBrowserCookie(),...headers} : headers;
 const socket=io(url,{transports:['websocket'],reconnection:false,autoConnect:false,extraHeaders});clients.push(socket);
 await new Promise<void>((resolve,reject)=>{socket.once('connect',resolve);socket.once('connect_error',reject);socket.connect();});return socket;
}
async function emit(socket:Socket,event:string,input?:unknown):Promise<Extract<Reply,{ok:true}>>{
 const reply:Reply=await socket.timeout(3000).emitWithAck(event,input);
 if(!reply.ok)throw new Error(reply.error);return reply;
}
async function watch(socket: Socket): Promise<PublicTableSummary[]> {
 const reply: TablesReply = await socket.timeout(3000).emitWithAck('watchTables', {});
 if (!reply.ok) throw new Error(reply.error);
 return reply.tables;
}
describe('Real Socket.IO boundary',()=>{
 it('serves a health endpoint',async()=>{const response=await fetch(url+'/health');expect(response.status).toBe(200);expect(await response.json()).toEqual({ok:true});});
 it('publishes an automatic release after the pause between human plays',async()=>{
  await app.close();
  app=createHokmServer({botDelayMs:1,cardPauseMs:300,trickPauseMs:600});
  await new Promise<void>(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  url='http://127.0.0.1:'+(app.server.address() as AddressInfo).port;
  const sockets=await Promise.all([0,1,2,3].map(()=>connect()));
  const latest:(RoomView|undefined)[]=[];
  sockets.forEach((socket,index)=>socket.on('state',(state:RoomView)=>{latest[index]=state;}));
  const host=await emit(sockets[0],'create',{name:'Host'});let revision=host.state!.revision;
  for(let seat=1;seat<4;seat++){const joined=await emit(sockets[seat],'join',{name:'P'+seat,code:host.credentials!.code});revision=joined.state!.revision;}
  const act=async(seat:number,action:Action)=>{const reply=await emit(sockets[seat],'command',{...action,revision,requestId:randomUUID()});revision=reply.state!.revision;return reply.state!;};
  for(let seat=0;seat<4;seat++)await act(seat,{type:'ready',ready:true});
  const started=await act(0,{type:'start'});const playing=await act(started.game!.hakem,{type:'trump',suit:'clubs'});

  const paused=await act(playing.game!.turn,{type:'play',cardId:playing.game!.legalCardIds[0]});

  expect(paused.playPaused).toBe(true);
  const next=paused.game!.turn;
  await vi.waitFor(()=>expect(latest[next]?.revision).toBe(revision));
  expect(latest[next]!.game!.legalCardIds).toEqual([]);
  const early:Reply=await sockets[next].timeout(3000).emitWithAck('command',{type:'play',cardId:latest[next]!.game!.hand[0].id,revision,requestId:randomUUID()});
  expect(early).toEqual({ok:false,error:'Wait for the brief pause between plays.'});
  await vi.waitFor(()=>expect(latest[next]?.playPaused).toBe(false),{timeout:1_000});
  expect(latest[next]!.revision).toBe(revision);
 });
 it('rejects a foreign browser origin',async()=>{
  await expect(connect({Origin:'https://unrelated.example'})).rejects.toThrow();
 });
 it('requires the issued browser cookie to return before creating a player',async()=>{
  const unconfirmed=await connect(undefined,false);

  const create:Reply=await unconfirmed.timeout(3000).emitWithAck('create',{name:'No cookie'});
  expect(create).toEqual({ok:false,error:'Browser cookies are required to play. Enable cookies and reconnect.'});
 });
 it('rotates an unissued browser cookie before trusting it',async()=>{
  const forged=await connect({Cookie:'hokm-browser='+'f'.repeat(64)});

  const restore:Reply=await forged.timeout(3000).emitWithAck('resumeBrowser',{});
  expect(restore).toEqual({ok:true,reconnect:true});
  const create:Reply=await forged.timeout(3000).emitWithAck('create',{name:'Forged cookie'});
  expect(create).toEqual({ok:false,error:'Browser cookies are required to play. Enable cookies and reconnect.'});
 });
 it('rejects token resume without the owning confirmed browser cookie',async()=>{
  const ownerCookie={Cookie:await issueBrowserCookie()};
  const owner=await connect(ownerCookie);
  const created=await emit(owner,'create',{name:'Owner'});
  owner.disconnect();

  const unconfirmed=await connect(undefined,false);
  const missingCookie:Reply=await unconfirmed.timeout(3000).emitWithAck('resume',created.credentials);
  expect(missingCookie).toEqual({ok:false,error:'Browser cookies are required to play. Enable cookies and reconnect.'});

  const otherBrowser=await connect({Cookie:await issueBrowserCookie()});
  const wrongCookie:Reply=await otherBrowser.timeout(3000).emitWithAck('resume',created.credentials);
  expect(wrongCookie).toEqual({ok:false,error:'This session belongs to a different browser.'});
 });
 it('restores one browser cookie to its existing seat and rejects a second identity',async()=>{
  const cookie={Cookie:await issueBrowserCookie()};
  const first=await connect(cookie);
  const otherRoom=await connect({Cookie:await issueBrowserCookie()});
  const secondTab=await connect(cookie);
  const created=await emit(first,'create',{name:'Original'});
  const destination=await emit(otherRoom,'create',{name:'Other'});

  const duplicate:Reply=await secondTab.timeout(3000).emitWithAck('join',{name:'Alias',code:destination.credentials!.code});
  expect(duplicate).toEqual({ok:false,error:'This browser already has a seat. Open that seat or leave it first.'});

  const replaced=new Promise<void>(resolve=>first.once('replaced',resolve));
  const restored=await emit(secondTab,'resumeBrowser',{});
  expect(restored.state?.selfId).toBe(created.state?.selfId);
  expect(restored.state?.players).toHaveLength(1);
  await replaced;
 });
 it('rejects a case-insensitive duplicate table nickname without consuming the joiner session',async()=>{
  const host=await connect();
  const guest=await connect();
  const created=await emit(host,'create',{name:'Amin'});

  const duplicate:Reply=await guest.timeout(3000).emitWithAck('join',{name:' AMIN ',code:created.credentials!.code});

  expect(duplicate).toEqual({ok:false,error:'That name is already in use at this table.'});
  const joined=await emit(guest,'join',{name:'Friend',code:created.credentials!.code});
  expect(joined.state!.players.map(player=>player.name)).toEqual(['Amin','Friend']);
 });
 it('delivers personalized state to four people and recovers a disconnected seat',async()=>{
  const browserCookies=await Promise.all([0,1,2,3].map(async()=>({Cookie:await issueBrowserCookie()})));
  const sockets=await Promise.all(browserCookies.map(cookie=>connect(cookie)));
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
  const back=await connect(browserCookies[1]);const resumed=await emit(back,'resume',credentials[1]);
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
 it('sends public-table snapshots only to discovery subscribers', async () => {
  const watcher = await connect();
  const idle = await connect();
  const host = await connect();
  const watched: PublicTableSummary[][] = [];
  const leaked: PublicTableSummary[][] = [];
  watcher.on('tables', (tables) => watched.push(tables));
  idle.on('tables', (tables) => leaked.push(tables));

  expect(await watch(watcher)).toEqual([]);
  const created = await emit(host, 'create', { name: 'Host', visibility: 'public' });
  await vi.waitFor(() => expect(watched.at(-1)).toEqual([{
   code: created.credentials!.code,
   hostName: 'Host', occupiedSeats: 1, reconnectingSeats: 0,
  }]));
  expect(leaked).toEqual([]);
  expect(JSON.stringify(watched)).not.toContain(created.credentials!.token);

  const malformed: TablesReply = await watcher.timeout(3000).emitWithAck('watchTables', { extra: true });
  expect(malformed).toEqual({ ok: false, error: 'Invalid discovery request.' });
  await watcher.timeout(3000).emitWithAck('unwatchTables', {});
  const count = watched.length;
  await emit(await connect(), 'create', { name: 'Later', visibility: 'public' });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(watched).toHaveLength(count);
 });
 it('returns a fresh full snapshot whenever a watcher resubscribes', async () => {
  const watcher = await connect();
  expect(await watch(watcher)).toEqual([]);
  await watcher.timeout(3000).emitWithAck('unwatchTables', {});
  const host = await connect();
  const created = await emit(host, 'create', { name: 'Host', visibility: 'public' });

  expect(await watch(watcher)).toEqual([{
   code: created.credentials!.code,
   hostName: 'Host',
   occupiedSeats: 1,
   reconnectingSeats: 0,
  }]);
 });
 it('does not publish unchanged public tables for ready actions or card plays', async () => {
  const sockets = await Promise.all([0, 1, 2, 3].map(() => connect()));
  const host = sockets[0];
  const snapshots: PublicTableSummary[][] = [];
  host.on('tables', (tables) => snapshots.push(tables));
  await watch(host);
  const created = await emit(host, 'create', { name: 'Host', visibility: 'public' });
  let revision = created.state!.revision;
  const act = async (seat: number, action: Action) => {
   const reply = await emit(sockets[seat], 'command', { ...action, revision, requestId: randomUUID() });
   revision = reply.state!.revision;
   return reply.state!;
  };
  expect(snapshots).toHaveLength(1);
  await act(0, { type: 'ready', ready: true });
  await act(0, { type: 'ready', ready: false });
  expect(snapshots).toHaveLength(1);

  for (let seat = 1; seat < 4; seat += 1) {
   const joined = await emit(sockets[seat], 'join', { name: `Guest ${seat}`, code: created.credentials!.code });
   revision = joined.state!.revision;
  }
  // ACK on the subscriber's connection drains earlier publication packets.
  expect(await watch(host)).toEqual([]);
  expect(snapshots).toHaveLength(4);
  for (let seat = 0; seat < 4; seat += 1) await act(seat, { type: 'ready', ready: true });
  const started = await act(0, { type: 'start' });
  const playing = await act(started.game!.hakem, { type: 'trump', suit: 'hearts' });
  const played = await act(playing.selfSeat, { type: 'play', cardId: playing.game!.legalCardIds[0] });
  expect(played.game!.trick).toHaveLength(1);
  expect(await watch(host)).toEqual([]);
  expect(snapshots).toHaveLength(4);
 });
 it('publishes occupancy and disconnect availability changes', async () => {
  const watcher = await connect();
  const host = await connect();
  const guest = await connect();
  const snapshots: PublicTableSummary[][] = [];
  watcher.on('tables', (tables) => snapshots.push(tables));
  await watch(watcher);
  const created = await emit(host, 'create', { name: 'Host', visibility: 'public' });
  await emit(guest, 'join', { name: 'Guest', code: created.credentials!.code });
  await vi.waitFor(() => expect(snapshots.at(-1)?.[0].occupiedSeats).toBe(2));
  guest.disconnect();
  await vi.waitFor(() => expect(snapshots.at(-1)?.[0].reconnectingSeats).toBe(1));
 });
 it('removes a started table and restores it only after a completed match is rematched', async () => {
  const watcher = await connect();
  const host = await connect();
  const snapshots: PublicTableSummary[][] = [];
  let latest: RoomView | undefined;
  watcher.on('tables', (tables) => snapshots.push(tables));
  host.on('state', (state: RoomView) => { latest = state; });
  await watch(watcher);
  const created = await emit(host, 'create', { name: 'Host', visibility: 'public' });
  let revision = created.state!.revision;
  let actionCount = 0;
  let rateWindowTime = Date.now();
  const act = async (action: Action) => {
   actionCount += 1;
   if (actionCount % 45 === 0) {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(rateWindowTime += 11_000);
    try {
     expect(await host.timeout(3000).emitWithAck('unwatchTables', {})).toEqual({ ok: true });
    } finally {
     clock.mockRestore();
    }
   }
   revision = latest?.revision ?? revision;
   const reply = await emit(host, 'command', { ...action, requestId: randomUUID(), revision });
   if (!latest || latest.revision < reply.state!.revision) latest = reply.state!;
   revision = latest.revision;
   return latest;
  };
  await vi.waitFor(() => expect(snapshots.at(-1)?.[0].code).toBe(created.credentials!.code));
  await act({ type: 'ready', ready: true });
  await act({ type: 'start', withBots: true });
  await vi.waitFor(() => expect(snapshots.at(-1)).toEqual([]));

  let steps = 0;
  while (latest?.game?.phase !== 'matchEnd' && steps++ < 1200) {
   const before = latest!.revision;
   if (latest!.game!.phase === 'trump' && latest!.game!.hakem === latest!.selfSeat) {
    await act({ type: 'trump', suit: 'clubs' });
   } else if (latest!.game!.phase === 'handEnd') {
    await act({ type: 'next' });
   } else if (latest!.game!.phase === 'playing' && latest!.game!.turn === latest!.selfSeat) {
    await act({ type: 'play', cardId: latest!.game!.legalCardIds[0] });
   } else {
    await vi.waitFor(() => expect(latest?.revision).toBeGreaterThan(before), { timeout: 3000 });
    revision = latest!.revision;
   }
  }
  expect(steps).toBeLessThan(1200);
  expect(latest?.game?.phase).toBe('matchEnd');
  expect(snapshots.at(-1)).toEqual([]);
  await act({ type: 'rematch' });
  await vi.waitFor(() => expect(snapshots.at(-1)?.[0]).toMatchObject({
   code: created.credentials!.code, hostName: 'Host', occupiedSeats: 1, reconnectingSeats: 0,
  }));
 });
 it('allows exactly one concurrent join for the final seat', async () => {
  const sockets = await Promise.all([0, 1, 2, 3, 4].map(() => connect()));
  const host = await emit(sockets[0], 'create', { name: 'Host', visibility: 'public' });
  await emit(sockets[1], 'join', { name: 'One', code: host.credentials!.code });
  await emit(sockets[2], 'join', { name: 'Two', code: host.credentials!.code });
  const attempts: Reply[] = await Promise.all([3, 4].map((index) =>
   sockets[index].timeout(3000).emitWithAck('join', { name: `Racer ${index}`, code: host.credentials!.code })));
  expect(attempts.filter((reply) => reply.ok)).toHaveLength(1);
  expect(attempts.filter((reply) => !reply.ok && /full/i.test(reply.error))).toHaveLength(1);
 });
 it('shares the per-socket action limit with discovery requests', async () => {
  const watcher = await connect();
  await emit(watcher, 'create', { name: 'Rate limited host' });
  for (let count = 0; count < 59; count += 1) {
   expect(await watcher.timeout(3000).emitWithAck('watchTables', {})).toMatchObject({ ok: true });
  }
  expect(await watcher.timeout(3000).emitWithAck('unwatchTables', {})).toEqual({
   ok: false, error: 'Too many actions. Please wait a few seconds.',
  });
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
