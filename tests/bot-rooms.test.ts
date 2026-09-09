import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { RoomManager } from '../server/rooms';
import { createDeck } from '../shared/rules';

function setup(count = 1, hostName = 'Host') {
  let now = 1000;
  const manager = new RoomManager({ now: () => now, deck: createDeck, hakem: () => 1 });
  const host = manager.create('s0', hostName);
  for (let i = 1; i < count; i++) manager.join('s' + i, 'Human ' + i, host.credentials.code);
  const view = (socket = 's0') => manager.views(host.credentials.code).find(v => v.socketId === socket)!.state;
  const act = (input: object, socket = 's0') => manager.command(socket, { ...input, revision: view(socket).revision, requestId: randomUUID() });
  const ready = () => { for (let i = 0; i < count; i++) act({ type: 'ready', ready: true }, 's' + i); };
  return { manager, host, view, act, ready, setNow: (value: number) => { now = value; } };
}

describe('Mixed human and bot rooms', () => {
  it('gives newly added bots unique nicknames when a human uses the default bot name', () => {
    const s = setup(1, 'bot 2'); s.ready();

    const state = s.act({ type: 'start', withBots: true });

    expect(state.players.map(player => player.name)).toEqual(['bot 2', 'Bot 2 (2)', 'Bot 3', 'Bot 4']);
  });
  it('gives a takeover bot a unique nickname when another human uses its default name', () => {
    const manager = new RoomManager({ deck: createDeck, hakem: () => 1 });
    const host = manager.create('s0', 'Host');
    manager.join('s1', 'Bot 1', host.credentials.code);
    manager.join('s2', 'Friend 2', host.credentials.code);
    manager.join('s3', 'Friend 3', host.credentials.code);
    const view = (socket: string) => manager.views(host.credentials.code).find(item => item.socketId === socket)!.state;
    const act = (socket: string, input: object) => manager.command(socket, { ...input, revision: view(socket).revision, requestId: randomUUID() });
    for (let seat = 0; seat < 4; seat += 1) act(`s${seat}`, { type: 'ready', ready: true });
    act('s0', { type: 'start' });

    manager.leave('s0');

    expect(view('s1').players.find(player => player.seat === 0)?.name).toBe('Bot 1 (2)');
  });
  it.each([1, 2, 3, 4])('starts with %i humans and fills only empty seats', count => {
    const s = setup(count); s.ready();
    const state = s.act({ type: 'start', withBots: true });
    expect(state.game?.phase).toBe('trump');
    expect(state.players).toHaveLength(4);
    expect(state.players.filter(p => p.kind === 'bot')).toHaveLength(4 - count);
    expect(s.manager.views(state.code)).toHaveLength(count);
    expect(new Set(state.players.map(p => p.seat)).size).toBe(4);
  });
  it('preserves humans in noncontiguous seats and fills precisely the holes', () => {
    const s=setup(2);
    s.act({type:'seat',seat:3});
    s.ready();
    const humans=s.view().players.map(p=>({id:p.id,seat:p.seat}));
    const state=s.act({type:'start',withBots:true});
    expect(state.players.filter(p=>p.kind==='human').map(p=>({id:p.id,seat:p.seat}))).toEqual(humans);
    expect(state.players.filter(p=>p.kind==='bot').map(p=>p.seat)).toEqual([0,2]);
    expect(state.selfSeat).toBe(3);
  });
  it('requires host authority and every human ready, leaving rejected starts unchanged', () => {
    const s = setup(2);
    const before = s.view();
    expect(() => s.act({ type: 'start', withBots: true })).toThrow(/ready/i);
    expect(s.view()).toEqual(before);
    s.ready();
    expect(() => s.act({ type: 'start', withBots: true }, 's1')).toThrow(/host/i);
    s.manager.disconnect('s1');
    expect(() => s.act({ type: 'start', withBots: true })).toThrow(/connected/i);
    expect(s.view().players).toHaveLength(2);
  });
  it('continues a mixed match on leave, retaining a human host', () => {
    const s = setup(2); s.ready(); s.act({ type: 'start', withBots: true });
    s.manager.leave('s0');
    const state = s.view('s1');
    expect(state.game).not.toBeNull();
    expect(state.players).toHaveLength(4);
    expect(state.players.filter(p=>p.kind==='bot')).toHaveLength(3);
    expect(state.hostId).toBe(state.selfId);
    expect(state.endedReason).toBeNull();
  });
  it('preserves reconnect grace and replaces the missing human on expiry', () => {
    const s = setup(2); s.ready(); s.act({ type: 'start', withBots: true });
    s.manager.disconnect('s1');
    expect(s.view().pausedUntil).toBe(121000);
    s.setNow(121000); s.manager.expire();
    expect(s.view().game).not.toBeNull();
    expect(s.view().players.filter(p=>p.kind==='bot')).toHaveLength(3);
    expect(s.view().pausedUntil).toBeNull();
  });
  it('deletes the room when its last human leaves', () => {
    const s = setup(); s.ready(); s.act({ type: 'start', withBots: true });
    s.manager.leave('s0');
    expect(() => s.manager.join('new', 'New', s.host.credentials.code)).toThrow(/not found/i);
  });
});
