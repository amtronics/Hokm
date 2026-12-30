import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameController } from '../src/useGame';
import type { RoomView } from '../shared/types';

type Effect = () => void | (() => void);
type Ack = (reply: unknown) => void;

function dependenciesChanged(previous: readonly unknown[] | undefined, next: readonly unknown[] | undefined): boolean {
  return !previous || !next || previous.length !== next.length || previous.some((value, index) => value !== next[index]);
}

function createHookRuntime() {
  type Slot = { value?: unknown; dependencies?: readonly unknown[]; effect?: Effect; cleanup?: () => void };
  let slots: Slot[] = [];
  let cursor = 0;
  let hook: (() => unknown) | null = null;
  let current: unknown;
  const pendingEffects = new Set<number>();

  const flushEffects = () => {
    const effects = [...pendingEffects];
    pendingEffects.clear();
    for (const index of effects) {
      const slot = slots[index];
      slot.cleanup?.();
      const cleanup = slot.effect?.();
      slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
    }
  };
  const render = () => {
    if (!hook) throw new Error('No hook is mounted.');
    cursor = 0;
    current = hook();
    flushEffects();
  };
  const useState = <Value,>(initial: Value | (() => Value)): [Value, (next: Value | ((value: Value) => Value)) => void] => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = { value: typeof initial === 'function' ? (initial as () => Value)() : initial };
    const setValue = (next: Value | ((value: Value) => Value)) => {
      const previous = slots[index].value as Value;
      slots[index].value = typeof next === 'function' ? (next as (value: Value) => Value)(previous) : next;
      render();
    };
    return [slots[index].value as Value, setValue];
  };
  const useRef = <Value,>(initial: Value): { current: Value } => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = { value: { current: initial } };
    return slots[index].value as { current: Value };
  };
  const useCallback = <Value,>(callback: Value, dependencies: readonly unknown[]): Value => {
    const index = cursor++;
    const slot = slots[index];
    if (!slot || dependenciesChanged(slot.dependencies, dependencies)) slots[index] = { value: callback, dependencies };
    return slots[index].value as Value;
  };
  const useEffect = (effect: Effect, dependencies?: readonly unknown[]) => {
    const index = cursor++;
    const slot = slots[index];
    if (!slot || dependenciesChanged(slot.dependencies, dependencies)) {
      slots[index] = { ...slot, dependencies, effect };
      pendingEffects.add(index);
    }
  };

  return {
    react: { useState, useRef, useCallback, useEffect },
    mount(nextHook: () => unknown) {
      hook = nextHook;
      render();
      return current;
    },
    get current() { return current; },
    reset() {
      for (const slot of slots) slot.cleanup?.();
      slots = [];
      cursor = 0;
      hook = null;
      current = undefined;
      pendingEffects.clear();
    },
  };
}

function createSocketHarness() {
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  const emitted: { event: string; input: unknown; ack?: Ack }[] = [];
  let onEmit: (event: string, input: unknown, ack?: Ack) => void = () => undefined;
  let browserReply: unknown = { ok: true };
  const socket = {
    connected: true,
    emit(event: string, ...args: unknown[]) {
      const maybeAck = args.at(-1);
      const ack = typeof maybeAck === 'function' ? maybeAck as Ack : undefined;
      const input = ack ? args[0] : undefined;
      emitted.push({ event, input, ack });
      if (event === 'resumeBrowser') { ack?.(browserReply); return; }
      onEmit(event, input, ack);
    },
    on(event: string, listener: (...args: unknown[]) => void) {
      const handlers = listeners.get(event) ?? new Set();
      handlers.add(listener);
      listeners.set(event, handlers);
    },
    off(event: string, listener: (...args: unknown[]) => void) {
      listeners.get(event)?.delete(listener);
    },
    connect() { socket.connected = true; },
    disconnect() {
      if (!socket.connected) return;
      socket.connected = false;
      for (const listener of listeners.get('disconnect') ?? []) listener('io client disconnect');
    },
  };

  return {
    socket,
    emitted,
    setBrowserReply(reply: unknown) { browserReply = reply; },
    setOnEmit(next: (event: string, input: unknown, ack?: Ack) => void) { onEmit = next; },
    trigger(event: string, ...args: unknown[]) {
      for (const listener of listeners.get(event) ?? []) listener(...args);
    },
    reset() {
      socket.connected = true;
      emitted.length = 0;
      listeners.clear();
      onEmit = () => undefined;
      browserReply = { ok: true };
    },
  };
}

function createTimerHarness() {
  let nextId = 1;
  const timers = new Map<number, () => void>();
  return {
    setTimeout(callback: () => void) {
      const id = nextId++;
      timers.set(id, callback);
      return id;
    },
    clearTimeout(id: number) { timers.delete(id); },
    pendingIds() { return [...timers.keys()]; },
    fire(id: number) {
      const callback = timers.get(id);
      if (!callback) throw new Error(`Timer ${id} is not pending.`);
      timers.delete(id);
      callback();
    },
    reset() {
      nextId = 1;
      timers.clear();
    },
  };
}

const runtime = vi.hoisted(createHookRuntime);
const socketHarness = vi.hoisted(createSocketHarness);

vi.mock('react', () => runtime.react);
vi.mock('socket.io-client', () => ({ io: () => socketHarness.socket }));

const timers = createTimerHarness();
const roomState: RoomView = {
  code: 'ABC234', visibility: 'public', revision: 1, selfId: 'self', selfSeat: 0, hostId: 'self',
  players: [{ id: 'self', name: 'Amin', seat: 0, kind: 'human', connected: true, ready: false, cardCount: 0 }],
  game: null, pausedUntil: null, playPaused: false, endedReason: null,
};

async function settle() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

async function mountGame(): Promise<GameController> {
  const { useGame } = await import('../src/useGame');
  return runtime.mount(useGame) as GameController;
}

beforeEach(() => {
  vi.resetModules();
  runtime.reset();
  socketHarness.reset();
  timers.reset();
  const values = new Map<string, string>();
  vi.stubGlobal('window', {
    setTimeout: (callback: () => void) => timers.setTimeout(callback),
    clearTimeout: (id: number) => timers.clearTimeout(id),
    location: { pathname: '/', origin: 'http://example.test' },
    history: { replaceState: () => undefined },
  });
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
});

afterEach(() => {
  runtime.reset();
  vi.unstubAllGlobals();
});

describe('useGame entry and discovery lifecycles', () => {
  it('gives an explicit retry one fresh cookie-confirmation reconnect', async () => {
    socketHarness.setBrowserReply({ ok: true, reconnect: true });
    await mountGame();
    await settle();
    socketHarness.trigger('connect');
    await settle();
    expect((runtime.current as GameController).error).toMatch(/cookies are required/i);
    expect((runtime.current as GameController).connection).toBe('disconnected');

    (runtime.current as GameController).retryConnection();
    socketHarness.trigger('connect');
    await settle();

    expect(socketHarness.socket.connected).toBe(true);
    expect((runtime.current as GameController).error).toBeNull();
  });

  it('explains an expired seat and resumes discovery without sending stale credentials', async () => {
    sessionStorage.setItem('hokm.credentials', JSON.stringify({ code: 'OLD234', token: 'old-token' }));
    const table = { code: 'NEW234', hostName: 'Host', occupiedSeats: 1, reconnectingSeats: 0 };
    socketHarness.setOnEmit((event, _input, ack) => {
      if (event === 'watchTables') ack?.({ ok: true, tables: [table] });
    });

    await mountGame();
    await settle();

    const controller = runtime.current as GameController;
    expect(controller.error).toBe('Session expired. Please join again.');
    expect(controller.state).toBeNull();
    expect(controller.connection).toBe('connected');
    expect(sessionStorage.getItem('hokm.credentials')).toBeNull();
    expect(socketHarness.emitted.map(({ event, input }) => ({ event, input }))).toEqual([
      { event: 'resumeBrowser', input: {} },
      { event: 'watchTables', input: {} },
    ]);
    expect(controller.tables).toEqual([table]);
    expect(controller.tablesLoading).toBe(false);
  });

  it('prefers the cookie-bound current seat over stale credentials from this tab', async () => {
    sessionStorage.setItem('hokm.credentials', JSON.stringify({ code: 'OLD234', token: 'old-token' }));
    socketHarness.setBrowserReply({ ok: true, credentials: { code: 'ABC234', token: 'current-token' }, state: roomState });

    await mountGame();
    await settle();

    expect(socketHarness.emitted.map((message) => message.event)).toEqual(['resumeBrowser']);
    expect((runtime.current as GameController).state?.code).toBe('ABC234');
    expect((runtime.current as GameController).error).toBeNull();
    expect(sessionStorage.getItem('hokm.credentials')).toBe(JSON.stringify({ code: 'ABC234', token: 'current-token' }));
  });

  it('reconnects once to confirm a newly issued browser cookie before discovery', async () => {
    socketHarness.setBrowserReply({ ok: true, reconnect: true });
    await mountGame();
    await settle();
    expect((runtime.current as GameController).connection).toBe('connecting');
    socketHarness.setBrowserReply({ ok: true });

    socketHarness.trigger('connect');
    await settle();

    expect(socketHarness.emitted.map((message) => message.event)).toEqual(['resumeBrowser', 'resumeBrowser', 'watchTables']);
    expect((runtime.current as GameController).error).toBeNull();
  });

  it('restores the cookie-bound browser session before starting discovery', async () => {
    socketHarness.setBrowserReply({ ok: true, credentials: { code: 'ABC234', token: 'token' }, state: roomState });

    await mountGame();
    await settle();

    expect(socketHarness.emitted.map((message) => message.event)).toEqual(['resumeBrowser']);
    expect((runtime.current as GameController).state?.selfId).toBe('self');
    expect(sessionStorage.getItem('hokm.credentials')).toBe(JSON.stringify({ code: 'ABC234', token: 'token' }));
  });

  it.each(['initial', 'refresh'])('keeps the newer tables event decoded after the %s watch ACK', async (mode) => {
    const watchAcks: Ack[] = [];
    socketHarness.setOnEmit((event, _input, ack) => {
      if (event === 'watchTables' && ack) watchAcks.push(ack);
    });
    const controller = await mountGame();
    if (mode === 'refresh') {
      watchAcks[0]({ ok: true, tables: [] });
      await settle();
      void controller.refreshTables();
    }
    const table = { code: 'ABC234', hostName: 'Host', occupiedSeats: 1, reconnectingSeats: 0 };
    // Socket.IO can decode both packets before either promise continuation runs.
    queueMicrotask(() => watchAcks.at(-1)!({ ok: true, tables: [table] }));
    queueMicrotask(() => socketHarness.trigger('tables', [{ ...table, occupiedSeats: 2 }]));
    await settle();
    expect((runtime.current as GameController).tables[0].occupiedSeats).toBe(2);
  });

  it('lets a refresh ACK supersede tables events decoded before it', async () => {
    const watchAcks: Ack[] = [];
    socketHarness.setOnEmit((event, _input, ack) => {
      if (event === 'watchTables' && ack) watchAcks.push(ack);
    });
    const controller = await mountGame();
    watchAcks[0]({ ok: true, tables: [] });
    await settle();
    const refresh = controller.refreshTables();
    const table = { code: 'ABC234', hostName: 'Host', occupiedSeats: 1, reconnectingSeats: 0 };
    queueMicrotask(() => socketHarness.trigger('tables', [table]));
    queueMicrotask(() => watchAcks[1]({ ok: true, tables: [{ ...table, occupiedSeats: 2 }] }));
    await refresh;
    expect((runtime.current as GameController).tables[0].occupiedSeats).toBe(2);
  });

  it.each(['success', 'failure', 'cancelled'])('handles reconnect during unsubscribe before %s entry', async (outcome) => {
    socketHarness.setOnEmit((event, _input, ack) => {
      if (event === 'watchTables') ack?.({ ok: true, tables: [] });
      if (event === 'create') ack?.(outcome === 'failure'
        ? { ok: false, error: 'Room unavailable.' }
        : { ok: true, credentials: { code: 'ABC234', token: 'token' }, state: roomState });
    });
    const controller = await mountGame();
    await settle();
    const entry = controller.createRoom('Amin', 'public');
    const [unwatchTimer] = timers.pendingIds();
    socketHarness.socket.connected = false;
    socketHarness.trigger('disconnect');
    socketHarness.socket.connected = true;
    socketHarness.trigger('connect');
    if (outcome === 'cancelled') controller.returnHome();
    timers.fire(unwatchTimer);
    await entry;
    await settle();
    const events = socketHarness.emitted.map((message) => message.event).filter((event) => event !== 'resumeBrowser');
    expect(events).toEqual(outcome === 'success'
      ? ['watchTables', 'unwatchTables', 'create']
      : outcome === 'failure'
        ? ['watchTables', 'unwatchTables', 'create', 'watchTables']
        : ['watchTables', 'unwatchTables', 'watchTables']);
    expect((runtime.current as GameController).state?.code ?? null).toBe(outcome === 'success' ? 'ABC234' : null);
    expect((runtime.current as GameController).pending).toBe(false);
    if (outcome !== 'success') {
      socketHarness.trigger('tables', [{ code: 'NEW234', hostName: 'Host', occupiedSeats: 1, reconnectingSeats: 0 }]);
      expect((runtime.current as GameController).tables[0].code).toBe('NEW234');
    }
  });

  it('keeps entry locked while an unsubscribe acknowledgement is delayed', async () => {
    const unwatchAcks: Ack[] = [];
    socketHarness.setOnEmit((event, _input, ack) => {
      if (event === 'watchTables') ack?.({ ok: true, tables: [] });
      if (event === 'unwatchTables' && ack) unwatchAcks.push(ack);
      if (event === 'create') ack?.({ ok: true, credentials: { code: 'ABC234', token: 'token' }, state: roomState });
    });
    const controller = await mountGame();
    await settle();

    const firstEntry = controller.createRoom('Amin', 'public');
    const secondEntry = controller.createRoom('Amin', 'public');
    try {
      expect((runtime.current as GameController).pending).toBe(true);
      expect(socketHarness.emitted.filter((message) => message.event === 'unwatchTables')).toHaveLength(1);
      expect(socketHarness.emitted.filter((message) => message.event === 'create')).toHaveLength(0);
    } finally {
      for (const ack of unwatchAcks) ack({ ok: true });
      await Promise.all([firstEntry, secondEntry]);
    }

    expect(socketHarness.emitted.filter((message) => message.event === 'create')).toHaveLength(1);
    expect((runtime.current as GameController).state?.code).toBe('ABC234');
    expect((runtime.current as GameController).pending).toBe(false);
  });

  it('ignores an earlier watch timeout after reconnecting with a fresh table snapshot', async () => {
    const watchAcks: Ack[] = [];
    socketHarness.setOnEmit((event, _input, ack) => {
      if (event === 'watchTables' && ack) watchAcks.push(ack);
    });
    await mountGame();
    await settle();
    const [firstWatchTimer] = timers.pendingIds();
    expect(watchAcks).toHaveLength(1);

    socketHarness.socket.connected = false;
    socketHarness.trigger('disconnect');
    socketHarness.socket.connected = true;
    socketHarness.trigger('connect');
    await settle();
    expect(watchAcks).toHaveLength(2);
    watchAcks[1]({ ok: true, tables: [{ code: 'NEW234', hostName: 'New host', occupiedSeats: 1, reconnectingSeats: 0 }] });
    await settle();

    timers.fire(firstWatchTimer);
    await settle();

    const controller = runtime.current as GameController;
    expect(controller.tables).toEqual([{ code: 'NEW234', hostName: 'New host', occupiedSeats: 1, reconnectingSeats: 0 }]);
    expect(controller.tablesError).toBeNull();
    expect(controller.tablesLoading).toBe(false);
  });
});
