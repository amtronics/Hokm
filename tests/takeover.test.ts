import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { RoomManager } from '../server/rooms';
import { createDeck } from '../shared/rules';
import type { Action } from '../shared/protocol';

function setup(count = 4) {
 let now = 1000;
 const manager = new RoomManager({ now: () => now, deck: createDeck, hakem: () => 0 });
 const host = manager.create('s0', 'Host');
 const entries = [host, ...Array.from({ length: count - 1 }, (_, i) => manager.join('s' + (i + 1), 'Human ' + (i + 1), host.credentials.code))];
 const code = host.credentials.code;
 const view = (socket = 's1') => manager.views(code).find(v => v.socketId === socket)!.state;
 const act = (socket: string, action: Action) => manager.command(socket, { ...action, revision: view(socket).revision, requestId: randomUUID() });
 const start = () => { for (let i = 0; i < count; i++) act('s' + i, { type: 'ready', ready: true }); act('s0', { type: 'start', withBots: true }); };
 return { manager, entries, code, view, act, start, setNow: (value: number) => { now = value; } };
}

describe('Bot takeover', () => {
 it.each(['leave', 'expiry'] as const)('preserves game and private hands on %s, replacing only the departed identity', reason => {
  const s = setup(); s.start(); s.act('s0', { type: 'trump', suit: 'hearts' });
  const hand = s.view('s0').game!.hand;
  s.act('s0', { type: 'play', cardId: hand[0].id });
  const before = s.view();
  if (reason === 'leave') s.manager.leave('s0');
  else { s.manager.disconnect('s0'); s.setNow(121000); s.manager.expire(); }
  const after = s.view();
  expect(after.game).toEqual(before.game);
  expect(after.players).toHaveLength(4);
  const replacement = after.players.find(p => p.seat === 0)!;
  expect(replacement.kind).toBe('bot');
  expect(replacement.replacedPlayerName).toBe('Host');
  expect(replacement.id).not.toBe(s.entries[0].state.selfId);
  expect(replacement.cardCount).toBe(12);
  expect(after.hostId).toBe(after.selfId);
  expect(after.pausedUntil).toBeNull();
  expect(after.endedReason).toBeNull();
  expect(() => s.manager.resume('back', s.entries[0].credentials)).toThrow(/expired/i);
  expect(() => s.manager.command('s0', { type: 'next', revision: after.revision, requestId: randomUUID() })).toThrow(/session/i);
  expect(() => s.manager.command('s1', { type: 'play', cardId: before.game!.legalCardIds[0], revision: before.revision, requestId: randomUUID() })).toThrow(/changed/i);
  expect(() => s.manager.join('new', 'New', s.code)).toThrow(/started/i);
  for (const entry of s.entries) expect(JSON.stringify(after)).not.toContain(entry.credentials.token);
 });
 it('lets the replacement Hakem use precisely the departed first five cards', () => {
  const s = setup(); s.start(); const hand = s.view('s0').game!.hand;
  s.manager.leave('s0');
  const bot = s.manager.botTurn(s.code)!;
  expect(bot).not.toBeNull(); expect(bot.selfSeat).toBe(0); expect(bot.game!.hand).toEqual(hand);
  expect(bot.game).not.toHaveProperty('hands'); expect(bot.game).not.toHaveProperty('deck');
  s.manager.botCommand(s.code, bot.selfId, { type: 'trump', suit: 'clubs', revision: bot.revision, requestId: randomUUID() });
  expect(s.view().game!.phase).toBe('playing');
 });
 it('gives the replacement exactly the current actor remaining hand and legal moves', () => {
  const s = setup(); s.start(); s.act('s0', { type: 'trump', suit: 'hearts' });
  s.act('s0', { type: 'play', cardId: s.view('s0').game!.legalCardIds[0] });
  const departed = s.view('s1'); const observer = s.view('s0');
  s.manager.leave('s1');
  const bot = s.manager.botTurn(s.code)!;
  expect(bot.game!.hand).toEqual(departed.game!.hand);
  expect(bot.game!.legalCardIds).toEqual(departed.game!.legalCardIds);
  expect(s.view('s0').game).toEqual(observer.game);
  s.manager.botCommand(s.code, bot.selfId, { type: 'play', cardId: bot.game!.legalCardIds[0], revision: bot.revision, requestId: randomUUID() });
  expect(s.view('s0').game!.trick).toHaveLength(2);
 });
 it('resolves staggered deadlines separately and permits a still-eligible reconnect before the sweep', () => {
  const s = setup(); s.start(); s.manager.disconnect('s0');
  s.setNow(60000); s.manager.disconnect('s2');
  s.setNow(121000);
  expect(() => s.manager.resume('late', s.entries[0].credentials)).toThrow(/expired/i);
  const restored = s.manager.resume('back2', s.entries[2].credentials);
  expect(restored.state.selfSeat).toBe(2);
  expect(restored.state.pausedUntil).toBe(121000);
  s.manager.expire();
  expect(s.view().pausedUntil).toBeNull();
  expect(s.view().players.filter(p => p.kind === 'bot')).toHaveLength(1);
 });
 it('keeps play paused after the first takeover until the other reservation expires', () => {
  const s = setup(); s.start(); s.manager.disconnect('s0');
  s.setNow(60000); s.manager.disconnect('s2');
  s.setNow(121000); s.manager.expire();
  expect(s.view().game).not.toBeNull(); expect(s.view().pausedUntil).toBe(180000);
  expect(s.manager.botTurn(s.code)).toBeNull();
  s.setNow(180000); s.manager.expire();
  expect(s.view().pausedUntil).toBeNull(); expect(s.manager.botTurn(s.code)).not.toBeNull();
  expect(s.view().players.filter(p => p.kind === 'bot')).toHaveLength(2);
 });
 it('preserves a reconnect just before the deadline without replacing the player', () => {
  const s = setup(); s.start(); const before = s.view('s0'); s.manager.disconnect('s0');
  s.setNow(120999); const resumed = s.manager.resume('back', s.entries[0].credentials);
  expect(resumed.state.selfId).toBe(before.selfId); expect(resumed.state.game).toEqual(before.game);
  s.setNow(121000); expect(s.manager.expire()).toEqual([]);
 });
 it('keeps reserved humans when the last connected human leaves and gives a returning human hosting', () => {
  const s = setup(3); s.start(); s.manager.disconnect('s1'); s.manager.disconnect('s2'); s.manager.leave('s0');
  const restored = s.manager.resume('back2', s.entries[2].credentials);
  expect(restored.state.game).not.toBeNull(); expect(restored.state.hostId).toBe(restored.state.selfId);
  expect(restored.state.pausedUntil).toBe(121000);
 });
 it('removes all-expired rooms and revokes every session', () => {
  const s = setup(2); s.start(); s.manager.disconnect('s0'); s.manager.disconnect('s1');
  s.setNow(121000); expect(s.manager.expire()).toEqual([s.code]);
  expect(s.manager.botTurn(s.code)).toBeNull();
  expect(() => s.manager.join('new', 'New', s.code)).toThrow(/not found/i);
  for (const e of s.entries) expect(() => s.manager.resume('back', e.credentials)).toThrow(/expired/i);
 });
 it('keeps lobby vacancy behavior without inserting bots', () => {
  const s = setup(2); s.manager.disconnect('s0'); s.setNow(121000); s.manager.expire();
  expect(s.view().players).toHaveLength(1); expect(s.view().game).toBeNull();
  expect(s.manager.join('new', 'New', s.code).state.selfSeat).toBe(0);
 });
});
