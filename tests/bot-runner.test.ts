import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoomManager } from '../server/rooms';
import { BotRunner } from '../server/bot-runner';
import { PlayPacingRunner } from '../server/play-pacing-runner';
import { createDeck } from '../shared/rules';
import { chooseBotAction } from '../server/bots';

afterEach(() => vi.useRealTimers());
function setup() {
 vi.useFakeTimers();
 const manager=new RoomManager({deck:createDeck,hakem:()=>1});
 const host=manager.create('host','Host');const code=host.credentials.code;
 const view=()=>manager.views(code)[0].state;
 const act=(action:object)=>manager.command('host',{...action,revision:view().revision,requestId:randomUUID()});
 act({type:'ready',ready:true});act({type:'start',withBots:true});
 const published:number[]=[];
 const runner=new BotRunner(manager,changed=>published.push(manager.views(changed)[0].state.revision),100);
 return {manager,host,code,view,act,runner,published};
}
describe('Server bot execution', () => {
 it('overlaps bot thinking with the pause instead of stacking both delays', () => {
  vi.useFakeTimers();
  const manager=new RoomManager({deck:createDeck,hakem:()=>1,cardPauseMs:100,trickPauseMs:200});
  const host=manager.create('host','Host');const code=host.credentials.code;
  const view=()=>manager.views(code)[0].state;
  const act=(action:object)=>manager.command('host',{...action,revision:view().revision,requestId:randomUUID()});
  act({type:'ready',ready:true});act({type:'start',withBots:true});
  let bots:BotRunner;let pacing:PlayPacingRunner;
  const publish=(changed:string)=>{pacing.update(changed);bots.update(changed);};
  pacing=new PlayPacingRunner(manager,publish);bots=new BotRunner(manager,publish,100);

  bots.update(code);
  vi.advanceTimersByTime(200);
  expect(view().game?.trick).toHaveLength(1);
  vi.advanceTimersByTime(99);
  expect(view().game?.trick).toHaveLength(1);
  vi.advanceTimersByTime(1);
  expect(view().game?.trick).toHaveLength(2);
  pacing.close();bots.close();
 });
 it('delays and publishes exactly one action at a time, ignoring repeated notifications', () => {
  const s=setup(); const before=s.view().revision;
  s.runner.update(s.code);s.runner.update(s.code);
  vi.advanceTimersByTime(99);expect(s.view().revision).toBe(before);
  vi.advanceTimersByTime(1);expect(s.view().game?.phase).toBe('playing');expect(s.published).toEqual([before+1]);
  vi.advanceTimersByTime(100);expect(s.view().game?.trick).toHaveLength(1);
  s.runner.close(); const last=s.view();vi.advanceTimersByTime(1000);expect(s.view()).toEqual(last);
 });
 it('skips an old revision and schedules a fresh move after an unnotified change', () => {
  const s=setup();s.runner.update(s.code);
  const bot=s.manager.botTurn(s.code)!;
  s.manager.botCommand(s.code,bot.selfId,{type:'trump',suit:'clubs',revision:bot.revision,requestId:randomUUID()});
  const changed=s.view();
  vi.advanceTimersByTime(100);expect(s.view()).toEqual(changed);expect(s.published).toEqual([]);
  vi.advanceTimersByTime(100);expect(s.view().game?.trick).toHaveLength(1);expect(s.published).toHaveLength(1);
  s.runner.close();
 });
 it('rechecks state even if a disconnect was not notified, and resumes after reconnect', () => {
  const s=setup();s.runner.update(s.code);s.manager.disconnect('host');
  vi.advanceTimersByTime(200);expect(s.published).toEqual([]);
  const restored=s.manager.resume('host',s.host.credentials);expect(restored.state.game?.phase).toBe('trump');
  s.runner.update(s.code);vi.advanceTimersByTime(100);expect(s.view().game?.phase).toBe('playing');s.runner.close();
 });
 it('cancels work when a room is deleted and on shutdown', () => {
  const s=setup();s.runner.update(s.code);s.manager.leave('host');s.runner.update(s.code);
  vi.advanceTimersByTime(1000);expect(s.published).toEqual([]);s.runner.close();s.runner.update(s.code);
  expect(vi.getTimerCount()).toBe(0);
 });
 it('shares schema, revision and legality validation and cannot authorize a human as a bot', () => {
  const s=setup();const bot=s.manager.botTurn(s.code)!;
  expect(bot.game).not.toHaveProperty('hands');expect(bot.game).not.toHaveProperty('deck');
  expect(JSON.stringify(bot)).not.toContain(s.host.credentials.token);
  const input={type:'trump',suit:'clubs',revision:bot.revision,requestId:randomUUID()};
  expect(()=>s.manager.botCommand(s.code,bot.selfId,{...input,suit:'invalid'})).toThrow(/invalid/i);
  expect(()=>s.manager.botCommand(s.code,s.host.state.selfId,input)).toThrow(/bot/i);
  expect(()=>s.manager.botCommand(s.code,bot.selfId,{...input,type:'next'})).toThrow();
  s.manager.botCommand(s.code,bot.selfId,input);
  expect(()=>s.manager.botCommand(s.code,bot.selfId,input)).toThrow(/duplicate/i);
  expect(()=>s.manager.botCommand(s.code,bot.selfId,{...input,requestId:randomUUID()})).toThrow(/changed/i);
  const current=s.manager.botTurn(s.code)!;
  expect(()=>s.manager.botCommand(s.code,bot.selfId,{type:'play',cardId:'spades-14',revision:current.revision,requestId:randomUUID()})).toThrow(/hand/i);
  s.runner.close();
 });
 it('finishes a mixed match and returns only unready humans to the lobby', () => {
  const s=setup();s.runner.update(s.code);let steps=0;
  while(s.view().game?.phase!=='matchEnd' && steps++<1200) {
   const state=s.view();const game=state.game!;
   if(game.phase==='handEnd') s.act({type:'next'});
   else if(game.turn===state.selfSeat) s.act(chooseBotAction({selfSeat:state.selfSeat,game})!);
   else vi.advanceTimersByTime(100);
   s.runner.update(s.code);
  }
  expect(steps).toBeLessThan(1200);expect(Math.max(...s.view().game!.scores)).toBeGreaterThanOrEqual(7);
  const reset=s.act({type:'rematch'});s.runner.update(s.code);
  expect(reset.game).toBeNull();expect(reset.players).toHaveLength(1);expect(reset.players[0].ready).toBe(false);
  expect(vi.getTimerCount()).toBe(0);s.runner.close();
 });
});


it.each(['leave', 'expiry'] as const)('completes a match after host %s and cleans replacement bots on rematch', reason => {
 vi.useFakeTimers();
 const manager = new RoomManager({ deck: createDeck, hakem: () => 0 });
 const host = manager.create('host', 'Host'); const code = host.credentials.code;
 manager.join('guest', 'Guest', code);
 const view = (socket = 'guest') => manager.views(code).find(v => v.socketId === socket)!.state;
 const act = (socket: string, action: object) => manager.command(socket, { ...action, revision: view(socket).revision, requestId: randomUUID() });
 act('host', { type: 'ready', ready: true }); act('guest', { type: 'ready', ready: true }); act('host', { type: 'start', withBots: true });
 const runner = new BotRunner(manager, () => {}, 100);
 try {
  if (reason === 'leave') manager.leave('host');
  else { manager.disconnect('host'); vi.advanceTimersByTime(120000); manager.expire(); }
  expect(view().hostId).toBe(view().selfId);
  runner.update(code); runner.update(code);
  const revision = view().revision;
  vi.advanceTimersByTime(99); expect(view().revision).toBe(revision);
  vi.advanceTimersByTime(1); expect(view().revision).toBe(revision + 1);
  let steps = 0;
  while (view().game?.phase !== 'matchEnd' && steps++ < 1200) {
   const state = view(); const game = state.game!;
   if (game.phase === 'handEnd') act('guest', { type: 'next' });
   else if (game.turn === state.selfSeat) act('guest', chooseBotAction({ selfSeat: state.selfSeat, game })!);
   else vi.advanceTimersByTime(100);
   runner.update(code);
  }
  expect(view().game?.phase).toBe('matchEnd');
  expect(steps).toBeLessThan(1200);
  act('guest', { type: 'rematch' }); runner.update(code);
  expect(view().game).toBeNull(); expect(view().players).toHaveLength(1);
  expect(view().players[0].ready).toBe(false); expect(vi.getTimerCount()).toBe(0);
 } finally { runner.close(); }
});

it('cancels a pending move across takeover revisions and clears timers when the last reserved human expires', () => {
 vi.useFakeTimers();
 const manager = new RoomManager({ deck: createDeck, hakem: () => 2 });
 const host = manager.create('host', 'Host'); const code = host.credentials.code;
 manager.join('guest', 'Guest', code);
 const view = (socket = 'guest') => manager.views(code).find(v => v.socketId === socket)!.state;
 const act = (socket: string, action: object) => manager.command(socket, { ...action, revision: view(socket).revision, requestId: randomUUID() });
 act('host', { type: 'ready', ready: true }); act('guest', { type: 'ready', ready: true }); act('host', { type: 'start', withBots: true });
 const runner = new BotRunner(manager, () => {}, 100);
 try {
  runner.update(code); vi.advanceTimersByTime(50);
  manager.leave('host'); runner.update(code);
  const revision = view().revision;
  vi.advanceTimersByTime(50); expect(view().revision).toBe(revision);
  vi.advanceTimersByTime(50); expect(view().revision).toBe(revision + 1);
  manager.disconnect('guest'); runner.update(code);
  vi.advanceTimersByTime(120000); manager.expire(); runner.update(code);
  expect(manager.botTurn(code)).toBeNull(); expect(vi.getTimerCount()).toBe(0);
 } finally { runner.close(); }
});
