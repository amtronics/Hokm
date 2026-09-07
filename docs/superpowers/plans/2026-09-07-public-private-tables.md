# Public and Private Tables Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let guest visitors discover and join player-created public tables while preserving code/link access to unlisted private rooms.

**Architecture:** Extend `RoomManager` with immutable room visibility and a privacy-safe discovery projection. Deliver full discovery snapshots to home-screen subscribers over the existing Socket.IO connection, while keeping room entry authoritative and atomic. Keep discovery state separate from private `RoomView` state in the React controller and render it through a focused table-browser component.

**Tech Stack:** TypeScript 5.9, React 19, Socket.IO 4.8, Express 5, Zod 4, Vitest 3, Playwright 1.55, CSS.

**Spec:** `docs/superpowers/specs/2026-09-07-public-private-tables-design.md`

## Global Constraints

- Keep guest nicknames, four seats, existing teams, host-controlled starts and server-authoritative gameplay.
- Add no dependencies.
- Requests from older clients that omit visibility default to `private`.
- Visibility is fixed at room creation.
- A running match cannot accept a new human, including a human replacing a bot.
- Private rooms are unlisted and accessible to anyone with the room code or invite link; there are no passwords or host approvals.
- Invite URLs use `/?room=ABC234` and never contain session tokens.
- Existing session restoration takes priority over an invite URL.
- Rooms and discovery remain in server memory and support one server instance.
- Preserve committed bot takeover, readiness, host transfer, reconnect grace and rematch behavior.

---

## File Structure

- Modify `shared/types.ts`: define `RoomVisibility`, `PublicTableSummary`, and expose visibility in the member's `RoomView`.
- Modify `shared/protocol.ts`: validate room creation visibility and define typed discovery subscribe/unsubscribe messages and table snapshots.
- Modify `server/rooms.ts`: store immutable visibility, project discoverable rooms, and retain existing authoritative join checks.
- Modify `server/index.ts`: manage discovery subscribers and publish changed full snapshots after relevant room mutations.
- Modify `src/useGame.ts`: hold discovery state, subscribe only from the home screen, create with visibility, and copy invite links.
- Create `src/PublicTables.tsx`: render loading, empty, error and available-table states with accessible join controls.
- Modify `src/App.tsx`: compose table discovery, public/private creation and invite-prefilled joining.
- Modify `src/Lobby.tsx`: display visibility and expose code/link copy controls.
- Modify `src/styles.css`: style the creation choice, public-table list and narrow-screen layout.
- Modify `tests/rooms.test.ts`: cover discovery projection, sorting, lifecycle and atomic capacity checks.
- Modify `tests/socket.test.ts`: cover typed subscriptions, privacy and update publication.
- Modify `tests/frontend.test.ts`: cover public-table rendering, creation choice, lobby visibility and invite parsing.
- Create `e2e/rooms-discovery.spec.ts`: cover independent-browser discovery, private links, races, reconnect display and mobile layout.
- Modify `README.md`, `docs/implementation.md`, and `docs/verification.md`: document behavior, architecture, limitations and verified commands.

---

### Task 1: Room Visibility and Discovery Projection

**Files:**
- Modify: `shared/types.ts`
- Modify: `shared/protocol.ts`
- Modify: `server/rooms.ts`
- Modify: `tests/rooms.test.ts`
- Modify: `tests/bot-rooms.test.ts`
- Modify: `tests/bot-runner.test.ts`
- Modify: `tests/takeover.test.ts`

**Interfaces:**
- Produces: `type RoomVisibility = 'public' | 'private'`
- Produces: `interface PublicTableSummary { code: string; hostName: string | null; occupiedSeats: number; reconnectingSeats: number }`
- Produces: `RoomManager.create(socketId: string, name: string, visibility?: RoomVisibility)`; omitted visibility means `private`.
- Produces: `RoomManager.publicTables(): PublicTableSummary[]`.
- Produces: `RoomView.visibility: RoomVisibility`.

- [ ] **Step 1: Write failing room-discovery tests**

First change the existing helper to accept an optional visibility while retaining its private default:

```ts
function setup(visibility: RoomVisibility = 'private') {
  let now = 1000;
  const manager = new RoomManager({ now: () => now, deck: createDeck, hakem: () => 0 });
  const host = manager.create('s0', 'Amin', visibility);
}
```

These are the only two changed lines in `setup`; retain its existing `players`, `view`, `act`, `start`, return value and `setNow` statements directly below them.

Add focused tests to `tests/rooms.test.ts` using fresh managers so the existing private-room behavior remains covered:

```ts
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
```

Extract the deterministic loop from the existing complete-match test into this local helper:

```ts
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
```

Use `finishMatch(s)` in the existing private complete-match test, then add:

```ts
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
```

The full rematch lobby stays hidden. Leaving creates capacity and proves that rematch preserved public visibility.

- [ ] **Step 2: Run the focused test and confirm the API is missing**

Run: `pnpm vitest run tests/rooms.test.ts`

Expected: FAIL because `RoomManager.create` does not accept visibility, `publicTables` does not exist, and `RoomView` has no `visibility`.

- [ ] **Step 3: Add the shared visibility and summary types**

Add to `shared/types.ts`:

```ts
export type RoomVisibility = 'public' | 'private';
export interface PublicTableSummary {
  code: string;
  hostName: string | null;
  occupiedSeats: number;
  reconnectingSeats: number;
}
```

Add `visibility: RoomVisibility` to `RoomView`. In `shared/protocol.ts`, replace the combined entry schema with exact schemas while retaining the same name/code messages:

```ts
export const nameSchema = z.string().trim().min(1).max(24);
export const createSchema = z.object({
  name: nameSchema,
  visibility: z.enum(['public', 'private']).optional(),
}).strict();
export const joinSchema = z.object({
  name: nameSchema,
  code: z.string().regex(/^[A-Z2-9]{6}$/),
}).strict();
export const discoveryRequestSchema = z.object({}).strict();
```

Do not add table-list events yet; Task 2 owns their transport contract.

- [ ] **Step 4: Store visibility and implement the privacy-safe projection**

In `server/rooms.ts`, import the new types, add `visibility: RoomVisibility` to `Room`, and change creation to:

```ts
create(socketId: string, name: string, visibility: RoomVisibility = 'private') {
  this.available(socketId);
  const clean = this.name(name);
  if (visibility !== 'public' && visibility !== 'private') throw new Error('Choose a valid room visibility.');
  // Existing capacity, code, session and room initialization follow.
}
```

Store `visibility` on the room and include it in `view()`. Add:

```ts
publicTables(): PublicTableSummary[] {
  return [...this.rooms.values()]
    .filter((room) => room.visibility === 'public')
    .filter((room) => room.game === null && room.players.length < 4)
    .filter((room) => room.players.some((player) => isHuman(player) && !!player.session.socketId))
    .map((room) => ({
      code: room.code,
      hostName: room.players.find((player) => isHuman(player) && player.id === room.hostId)?.name ?? null,
      occupiedSeats: room.players.length,
      reconnectingSeats: room.players.filter((player) => isHuman(player) && !player.session.socketId).length,
    }))
    .sort((left, right) => right.occupiedSeats - left.occupiedSeats || left.code.localeCompare(right.code));
}
```

Keep `join()` unchanged as the authoritative, synchronous capacity/game check. Update `name()` to validate with `nameSchema` rather than the removed combined schema.

- [ ] **Step 5: Update typed fixtures and run room/bot tests**

Add `visibility: 'private'` to hand-built `RoomView` fixtures. Existing calls to `manager.create(socketId, name)` must stay unchanged to prove backward-compatible private defaults.

Run: `pnpm vitest run tests/rooms.test.ts tests/bot-rooms.test.ts tests/bot-runner.test.ts tests/takeover.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit room visibility and projection**

```powershell
git add shared/types.ts shared/protocol.ts server/rooms.ts tests/rooms.test.ts tests/bot-rooms.test.ts tests/bot-runner.test.ts tests/takeover.test.ts
git commit -m "feat: add public room discovery model"
```

---

### Task 2: Live Discovery Socket Boundary

**Files:**
- Modify: `shared/protocol.ts`
- Modify: `server/index.ts`
- Modify: `tests/socket.test.ts`

**Interfaces:**
- Consumes: `RoomManager.publicTables(): PublicTableSummary[]` from Task 1.
- Produces: `type TablesReply = { ok: true; tables: PublicTableSummary[] } | { ok: false; error: string }`.
- Produces: client event `watchTables(input: {}, ack: (reply: TablesReply) => void): void`.
- Produces: client event `unwatchTables(input: {}, ack: (reply: { ok: true } | { ok: false; error: string }) => void): void`.
- Produces: server event `tables(tables: PublicTableSummary[]): void`.

- [ ] **Step 1: Write failing real-socket tests for snapshots, updates and privacy**

Add a typed helper beside the existing `emit()` in `tests/socket.test.ts`:

```ts
async function watch(socket: Socket): Promise<PublicTableSummary[]> {
  const reply: TablesReply = await socket.timeout(3000).emitWithAck('watchTables', {});
  if (!reply.ok) throw new Error(reply.error);
  return reply.tables;
}
```

Add these cases:

```ts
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
});

it('publishes occupancy, disconnect, start and rematch availability changes', async () => {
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
```

- [ ] **Step 2: Run socket tests and confirm the discovery events are undefined**

Run: `pnpm vitest run tests/socket.test.ts`

Expected: FAIL because `TablesReply`, `watchTables`, `unwatchTables` and `tables` are not defined.

- [ ] **Step 3: Define the discovery transport contract**

In `shared/protocol.ts`, import `PublicTableSummary`, `RoomVisibility`, and `RoomView` from `shared/types.ts`, then add:

```ts
export type TablesReply =
  | { ok: true; tables: PublicTableSummary[] }
  | { ok: false; error: string };
export type EmptyReply = { ok: true } | { ok: false; error: string };
```

Extend the event interfaces exactly as follows:

```ts
export interface ServerEvents {
  state: (state: RoomView) => void;
  replaced: () => void;
  tables: (tables: PublicTableSummary[]) => void;
}
export interface ClientEvents {
  create: (input: { name: string; visibility?: RoomVisibility }, ack: (reply: Reply) => void) => void;
  join: (input: { name: string; code: string }, ack: (reply: Reply) => void) => void;
  resume: (input: Credentials, ack: (reply: Reply) => void) => void;
  command: (input: Command, ack: (reply: Reply) => void) => void;
  leave: (ack: (reply: Reply) => void) => void;
  watchTables: (input: Record<string, never>, ack: (reply: TablesReply) => void) => void;
  unwatchTables: (input: Record<string, never>, ack: (reply: EmptyReply) => void) => void;
}
```

- [ ] **Step 4: Add subscriber management and changed-snapshot publication**

In `server/index.ts`, define `const TABLE_WATCHERS = 'public-table-watchers';` and keep the existing room publisher focused on `RoomView`. Refactor the existing connection-local rate counter into a helper used by room and discovery requests:

```ts
const withinRateLimit = () => {
  if (Date.now() - windowStart > 10_000) {
    windowStart = Date.now();
    count = 0;
  }
  return ++count <= 60;
};
```

The existing `run()` returns the current “Too many actions” reply when this helper returns false. Add a cached discovery fingerprint:

```ts
let tablesFingerprint = JSON.stringify(manager.publicTables());
const publishTables = () => {
  const tables = manager.publicTables();
  const fingerprint = JSON.stringify(tables);
  if (fingerprint === tablesFingerprint) return;
  tablesFingerprint = fingerprint;
  io.to(TABLE_WATCHERS).emit('tables', tables);
};
```

Call `publishTables()` after `create`, `join`, `resume`, `leave`, `disconnect`, relevant `command` mutations, and each `expire()` sweep. It is safe to call after every accepted command because the fingerprint suppresses card-play emissions. Keep `bots.update(code)` and personalized room publication unchanged.

Register these handlers inside `connection`:

```ts
socket.on('watchTables', async (input, ack) => {
  if (typeof ack !== 'function') return;
  if (!withinRateLimit()) return ack({ ok: false, error: 'Too many actions. Please wait a few seconds.' });
  const parsed = discoveryRequestSchema.safeParse(input);
  if (!parsed.success) return ack({ ok: false, error: 'Invalid discovery request.' });
  await socket.join(TABLE_WATCHERS);
  ack({ ok: true, tables: manager.publicTables() });
});
socket.on('unwatchTables', async (input, ack) => {
  if (typeof ack !== 'function') return;
  if (!withinRateLimit()) return ack({ ok: false, error: 'Too many actions. Please wait a few seconds.' });
  const parsed = discoveryRequestSchema.safeParse(input);
  if (!parsed.success) return ack({ ok: false, error: 'Invalid discovery request.' });
  await socket.leave(TABLE_WATCHERS);
  ack({ ok: true });
});
```

Parse `create` with `createSchema` and call `manager.create(socket.id, parsed.data.name, parsed.data.visibility)`. Parse `join` with `joinSchema`.

- [ ] **Step 5: Complete lifecycle and malformed-input assertions**

Extend socket tests to assert:

```ts
const malformed: TablesReply = await watcher.timeout(3000).emitWithAck('watchTables', { extra: true });
expect(malformed).toEqual({ ok: false, error: 'Invalid discovery request.' });
await watcher.timeout(3000).emitWithAck('unwatchTables', {});
const count = watched.length;
await emit(await connect(), 'create', { name: 'Later', visibility: 'public' });
await new Promise((resolve) => setTimeout(resolve, 50));
expect(watched).toHaveLength(count);
```

Exercise start/rematch using existing command helpers and assert a public table disappears at start, remains absent at `matchEnd`, and returns only after `rematch`. Avoid relying on timing alone: use `vi.waitFor` against the last snapshot.

Run: `pnpm vitest run tests/socket.test.ts tests/rooms.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit the live discovery boundary**

```powershell
git add shared/protocol.ts server/index.ts tests/socket.test.ts
git commit -m "feat: publish live public table availability"
```

---

### Task 3: Client Discovery Controller

**Files:**
- Modify: `src/useGame.ts`
- Modify: `tests/socket.test.ts`

**Interfaces:**
- Consumes: `watchTables`, `unwatchTables`, `tables`, `RoomVisibility`, `PublicTableSummary` from Tasks 1-2.
- Produces: `GameController.tables: PublicTableSummary[]`.
- Produces: `GameController.tablesLoading: boolean`.
- Produces: `GameController.tablesError: string | null`.
- Produces: `GameController.createRoom(name: string, visibility: RoomVisibility): Promise<void>`.
- Produces: `GameController.refreshTables(): Promise<void>`.
- Produces: `GameController.copyInviteLink(): Promise<void>`.

- [ ] **Step 1: Add a socket regression for a fresh resubscription snapshot**

Add to `tests/socket.test.ts`:

```ts
it('returns a fresh full snapshot whenever a watcher resubscribes', async () => {
  const watcher = await connect();
  expect(await watch(watcher)).toEqual([]);
  await watcher.timeout(3000).emitWithAck('unwatchTables', {});
  const host = await connect();
  const created = await emit(host, 'create', { name: 'Host', visibility: 'public' });
  expect(await watch(watcher)).toEqual([{
    code: created.credentials!.code,
    hostName: 'Host', occupiedSeats: 1, reconnectingSeats: 0,
  }]);
});
```

- [ ] **Step 2: Run the socket regression before client changes**

Run: `pnpm vitest run tests/socket.test.ts -t "fresh full snapshot"`

Expected: PASS. This pins the server behavior the reconnecting hook relies on.

- [ ] **Step 3: Extend the socket request helper and controller state**

In `src/useGame.ts`, import `PublicTableSummary`, `RoomVisibility`, `TablesReply`, and `EmptyReply`. Extend `SocketRequest` with:

```ts
| { event: 'watchTables'; input: Record<string, never> }
| { event: 'unwatchTables'; input: Record<string, never> }
```

Use a separate `emitDiscoveryWithTimeout()` returning `Promise<TablesReply | EmptyReply>` so room `Reply` handling stays type-safe. Add state:

```ts
const [tables, setTables] = useState<PublicTableSummary[]>([]);
const [tablesLoading, setTablesLoading] = useState(true);
const [tablesError, setTablesError] = useState<string | null>(null);
const watchingTablesRef = useRef(false);
```

- [ ] **Step 4: Implement explicit subscribe, unsubscribe and reconnect behavior**

Add a `refreshTables` callback that refuses to run while a room exists or restoration is pending, sets loading, calls `watchTables`, and replaces the entire snapshot only for the current lifecycle generation:

```ts
const refreshTables = useCallback(async () => {
  const socket = socketRef.current;
  if (!socket?.connected || stateRef.current || credentialsRef.current) return;
  const generation = lifecycleRef.current;
  setTablesLoading(true);
  setTablesError(null);
  try {
    const reply = await emitDiscoveryWithTimeout(socket, 'watchTables');
    if (generation !== lifecycleRef.current || stateRef.current) return;
    if (!reply.ok || !('tables' in reply)) throw new Error(reply.ok ? 'Incomplete table response.' : reply.error);
    watchingTablesRef.current = true;
    setTables(reply.tables);
  } catch {
    if (generation === lifecycleRef.current) setTablesError('Could not load public tables. Try again.');
  } finally {
    if (generation === lifecycleRef.current) setTablesLoading(false);
  }
}, []);
```

On `tables`, accept the full snapshot only when `watchingTablesRef.current`, there is no room, and there are no stored credentials. After connection, run restoration first; call `refreshTables()` only when there are no credentials. On disconnect set `watchingTablesRef.current = false` and retain the last list under the global connection-lost state. Before create/join, acknowledge `unwatchTables`, set the ref false, and increment the lifecycle generation so late table replies are ignored. After failed entry, resubscribe. After successful leave or `returnHome`, resubscribe. Component cleanup sends no awaited request; socket disconnection removes its server room membership.

- [ ] **Step 5: Create with visibility and add invite clipboard handling**

Change creation to:

```ts
const createRoom = useCallback(async (name: string, visibility: RoomVisibility) => {
  await enter({ event: 'create', input: { name: name.trim(), visibility } });
}, [enter]);
```

Extract the existing clipboard fallback into `copyText(value: string): Promise<void>`. Keep `copyCode()` behavior, and add:

```ts
const copyInviteLink = useCallback(async () => {
  const code = stateRef.current?.code;
  if (!code) return;
  const link = new URL(window.location.pathname || '/', window.location.origin);
  link.searchParams.set('room', code);
  try {
    await copyText(link.toString());
    setNotice(`Invite link for room ${code} copied.`);
    setError(null);
  } catch {
    setError(`Could not copy automatically. Room code: ${code}`);
  }
}, []);
```

After a successful create or join, clear a consumed query with `window.history.replaceState({}, '', window.location.pathname || '/')`. Return every new field and method from `useGame()`.

- [ ] **Step 6: Typecheck the controller and run transport regressions**

Run: `pnpm typecheck`

Expected: FAIL in `App.tsx` until Task 4 updates the old one-argument `createRoom` call and new required `RoomView.visibility` fixtures. Temporarily do not weaken the new interface to make the old UI compile.

Run: `pnpm vitest run tests/socket.test.ts`

Expected: PASS.

- [ ] **Step 7: Commit the controller together with Task 4**

Do not commit a deliberately non-typechecking tree. Task 4's commit includes `src/useGame.ts` after the UI consumes its interface.

---

### Task 4: Home Browser, Creation Choice and Invite Links

**Files:**
- Create: `src/PublicTables.tsx`
- Modify: `src/App.tsx`
- Modify: `src/Lobby.tsx`
- Modify: `src/styles.css`
- Modify: `tests/frontend.test.ts`
- Modify: `src/useGame.ts`

**Interfaces:**
- Consumes: all `GameController` discovery fields and methods from Task 3.
- Produces: `inviteCodeFromSearch(search: string): string` exported from `src/App.tsx` for a pure parser test.
- Produces: `PublicTablesProps { tables; loading; error; disabled; onJoin; onRefresh; onCreatePublic }`.
- Produces: `LobbyProps.onCopyInviteLink(): void`.

- [ ] **Step 1: Write failing pure-render tests**

In `tests/frontend.test.ts`, add `visibility: 'private'` to `room()`. Import `PublicTables` and `inviteCodeFromSearch`, then add:

```ts
it('parses only valid six-character invite codes', () => {
  expect(inviteCodeFromSearch('?room=abc234')).toBe('ABC234');
  expect(inviteCodeFromSearch('?room=ABC10Z')).toBe('');
  expect(inviteCodeFromSearch('?other=ABC234')).toBe('');
});

it('renders available, reconnecting, empty and failed public-table states', () => {
  const available = renderToStaticMarkup(createElement(PublicTables, {
    tables: [{ code: 'ABC234', hostName: 'Amin', occupiedSeats: 2, reconnectingSeats: 1 }],
    loading: false, error: null, disabled: false,
    onJoin: () => undefined, onRefresh: () => undefined,
  }));
  expect(available).toContain('Amin');
  expect(available).toContain('2 of 4 seats');
  expect(available).toContain('1 reconnecting');
  expect(available).toContain('aria-label="Join public table ABC234 hosted by Amin"');

  const empty = renderToStaticMarkup(createElement(PublicTables, {
    tables: [], loading: false, error: null, disabled: false,
    onJoin: () => undefined, onRefresh: () => undefined,
  }));
  expect(empty).toContain('No public tables are waiting');

  const failed = renderToStaticMarkup(createElement(PublicTables, {
    tables: [], loading: false, error: 'Could not load public tables. Try again.', disabled: false,
    onJoin: () => undefined, onRefresh: () => undefined,
  }));
  expect(failed).toContain('>Try again</button>');
});
```

Update the App test to expect `Public`, `Private`, `Available public tables`, and keep the existing nickname/code/accessibility assertions. Update Lobby tests with `onCopyInviteLink` and assert visibility plus both copy buttons.

- [ ] **Step 2: Run frontend tests and verify missing UI contracts**

Run: `pnpm vitest run tests/frontend.test.ts`

Expected: FAIL because the component, invite parser, visibility choice and link-copy control do not exist.

- [ ] **Step 3: Implement the focused public-table list component**

Create `src/PublicTables.tsx` with semantic heading/list markup. Its decision order is loading, error, empty, available. Each available row renders host fallback `Waiting for host`, `${occupiedSeats} of 4 seats`, the reconnecting count only when positive, and:

```tsx
<button
  type="button"
  disabled={disabled}
  onClick={() => onJoin(table.code)}
  aria-label={`Join public table ${table.code} hosted by ${table.hostName ?? 'Waiting for host'}`}
>
  Join
</button>
```

The error state uses `role="alert"`; the loading state uses `aria-busy="true"`; the empty state contains a button that calls a new `onCreatePublic` prop rather than trying to submit a form with no nickname. Add that prop to `PublicTablesProps` and to the tests; it focuses the nickname input and selects Public.

- [ ] **Step 4: Add invite parsing and public/private creation to App**

Export this pure helper:

```ts
export function inviteCodeFromSearch(search: string): string {
  const code = new URLSearchParams(search).get('room')?.trim().toUpperCase() ?? '';
  return /^[A-Z2-9]{6}$/.test(code) ? code : '';
}
```

Initialize code safely for SSR tests:

```ts
const [code, setCode] = useState(() =>
  typeof window === 'undefined' ? '' : inviteCodeFromSearch(window.location.search));
const [visibility, setVisibility] = useState<RoomVisibility>('public');
const nameInputRef = useRef<HTMLInputElement>(null);
```

Render the table browser without requiring a nickname. Public row Join sets the code; if a nickname exists, call `game.joinRoom(name, tableCode)`, otherwise focus the nickname field so the user can complete entry. The create submit calls `game.createRoom(name, visibility)`. Render Public/Private as a named radio group with concise explanatory copy. Keep manual code entry for both visibilities.

On initial render with a valid invite, show `Join room ABC234` near the join form. Do not automatically join. Because `useGame` restores credentials before watching tables and App renders the room whenever `game.state` exists, restoration takes precedence.

- [ ] **Step 5: Show room visibility and both sharing controls**

In `src/Lobby.tsx`, replace the hard-coded `Private room` eyebrow with:

```tsx
<p className="eyebrow">{state.visibility === 'public' ? 'Public table' : 'Private room'}</p>
```

Place `Copy code` and `Copy invite link` in a wrapping control group. Wire `onCopyInviteLink` from App to `game.copyInviteLink()`.

- [ ] **Step 6: Add responsive styles**

In `src/styles.css`, add focused classes for `.visibility-choice`, `.public-tables`, `.public-table-list`, `.public-table`, `.room-share-actions`, and status text. Use existing colors, border radii and 44px controls. At `max-width: 760px`, keep home content one column. At `max-width: 480px`, make each public table row a compact two-column grid and ensure long host names wrap. Do not hide room codes, statuses or buttons.

- [ ] **Step 7: Run frontend tests, typecheck and build**

Run: `pnpm vitest run tests/frontend.test.ts`

Expected: PASS.

Run: `pnpm typecheck`

Expected: PASS.

Run: `pnpm build`

Expected: PASS and output in `dist/client` plus `dist/server/index.js`.

- [ ] **Step 8: Commit the complete client slice**

```powershell
git add src/useGame.ts src/PublicTables.tsx src/App.tsx src/Lobby.tsx src/styles.css tests/frontend.test.ts
git commit -m "feat: browse and share public tables"
```

---

### Task 5: Browser-Level Public and Private Entry Flows

**Files:**
- Create: `e2e/rooms-discovery.spec.ts`
- Modify: `e2e/hokm.spec.ts`
- Modify: `e2e/bots.spec.ts`
- Modify: `e2e/ack-recovery.spec.ts`

**Interfaces:**
- Consumes: rendered table list, visibility controls, invite query and existing lobby controls.
- Produces: independent-session proof of discovery, privacy, invitations, capacity races, reconnect display and 360px layout.

- [ ] **Step 1: Keep existing browser helpers explicit about room creation**

Where existing tests create a room, leave Public selected unless the test asserts old private wording. Replace assertions such as `Create a private four-player room` with the accepted new entry copy. Do not change gameplay assertions.

- [ ] **Step 2: Write the public discovery and private invite browser test**

Create `e2e/rooms-discovery.spec.ts` with separate browser contexts. The public flow must:

```ts
test('visitors discover a public table while private tables stay unlisted but accept invite links', async ({ browser }) => {
  const publicHostContext = await browser.newContext();
  const privateHostContext = await browser.newContext();
  const visitorContext = await browser.newContext();
  const inviteeContext = await browser.newContext();
  const publicHost = await publicHostContext.newPage();
  const privateHost = await privateHostContext.newPage();
  const visitor = await visitorContext.newPage();
  const invitee = await inviteeContext.newPage();
  try {
    await publicHost.goto('/');
    await publicHost.getByRole('textbox', { name: 'Your name' }).fill('Public Host');
    await publicHost.getByRole('button', { name: 'Create room' }).click();
    const publicCode = (await publicHost.getByRole('heading', { name: /^Room / }).innerText()).replace('Room ', '');

    await privateHost.goto('/');
    await privateHost.getByRole('textbox', { name: 'Your name' }).fill('Private Host');
    await privateHost.getByRole('radio', { name: 'Private' }).check();
    await privateHost.getByRole('button', { name: 'Create room' }).click();
    const privateCode = (await privateHost.getByRole('heading', { name: /^Room / }).innerText()).replace('Room ', '');

    await visitor.goto('/');
    await expect(visitor.getByText(publicCode, { exact: true })).toBeVisible();
    await expect(visitor.getByText(privateCode, { exact: true })).toHaveCount(0);
    await visitor.getByRole('textbox', { name: 'Your name' }).fill('Visitor');
    await visitor.getByRole('button', { name: new RegExp(`Join public table ${publicCode}`) }).click();
    await expect(visitor.getByRole('heading', { name: 'Choose a seat' })).toBeVisible();

    await invitee.goto(`/?room=${privateCode.toLowerCase()}`);
    await expect(invitee.getByText(`Join room ${privateCode}`, { exact: true })).toBeVisible();
    await invitee.getByRole('textbox', { name: 'Your name' }).fill('Invitee');
    await invitee.getByRole('button', { name: 'Join room', exact: true }).click();
    await expect(invitee.getByText('Private room', { exact: true })).toBeVisible();
    expect(new URL(invitee.url()).search).toBe('');
  } finally {
    await Promise.all([publicHostContext.close(), privateHostContext.close(), visitorContext.close(), inviteeContext.close()]);
  }
});
```

Use one context per independent guest because credentials are stored in `sessionStorage`.

- [ ] **Step 3: Add capacity, reconnecting and mobile assertions**

Add a desktop-Chromium-only test that opens five guest contexts, creates a public room, fills two additional seats, and clicks the same final-seat Join button in two contexts with `Promise.all`. Assert one reaches `Choose a seat`, the other remains home with a `/full/i` alert, and the full table disappears from another watcher.

Add a disconnect case by closing a joined guest page while keeping its context; assert a watcher shows `1 reconnecting`, then reopen the page and assert restoration clears that label. Use the existing two-minute reservation behavior without waiting for expiry.

For the project's 360px mobile project, assert:

```ts
expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
expect(await page.locator('.public-table button').evaluateAll((buttons) => buttons.every((button) => {
  const rect = button.getBoundingClientRect();
  return rect.width >= 44 && rect.height >= 44;
}))).toBe(true);
```

- [ ] **Step 4: Run the new browser suite on Chromium**

Run: `pnpm exec playwright test e2e/rooms-discovery.spec.ts --project=desktop-chromium`

Expected: PASS.

- [ ] **Step 5: Run existing browser regressions on Chromium**

Run: `pnpm exec playwright test e2e/hokm.spec.ts e2e/bots.spec.ts e2e/ack-recovery.spec.ts --project=desktop-chromium`

Expected: PASS.

- [ ] **Step 6: Commit browser coverage**

```powershell
git add e2e/rooms-discovery.spec.ts e2e/hokm.spec.ts e2e/bots.spec.ts e2e/ack-recovery.spec.ts
git commit -m "test: cover public and private room entry"
```

---

### Task 6: Documentation and Final Verification

**Files:**
- Modify: `README.md`
- Modify: `docs/implementation.md`
- Modify: `docs/verification.md`

**Interfaces:**
- Consumes: final behavior and actual verification output from Tasks 1-5.
- Produces: user-facing instructions, architecture record, operational limits and dated verification evidence.

- [ ] **Step 1: Update user-facing room instructions**

In `README.md`, replace the “No accounts or matchmaking” entry description with guest public/private table behavior. Document:

- Public tables are player-created and visible only while waiting with space and a connected human.
- Private rooms are unlisted and joinable by code or `/?room=ABC234` invite.
- Public is selected by default in the current UI; older clients that omit visibility create private rooms.
- Discovery does not reserve a seat, so the final seat can be taken before Join completes.
- Disconnected lobby seats remain reserved during the existing 120-second grace period.
- Running and completed matches do not admit new humans; Play again can reopen a public lobby.
- Rooms and discovery disappear on a server restart and require the existing single-process deployment.

- [ ] **Step 2: Record the implemented architecture**

Add a “Public/private table discovery” milestone section to `docs/implementation.md`. Name `RoomManager.publicTables()`, the minimal summary fields, the Socket.IO subscription group, changed-snapshot suppression, authoritative join checks, the separate client discovery state, and invite precedence. State every deferred item from the spec without suggesting it is partially implemented.

- [ ] **Step 3: Run the complete automated verification**

Run in order:

```powershell
pnpm test
pnpm typecheck
pnpm build
pnpm test:e2e
```

Expected: every command exits 0. If a browser engine is unavailable for an environmental reason, preserve the exact failure output, run all available named projects, and record the limitation rather than claiming the complete command passed.

- [ ] **Step 4: Update the verification record with actual evidence**

In `docs/verification.md`, record the date, exact commands, test/file counts from output, browser projects exercised, and any environment limitation. Explicitly mention the concurrent final-seat test, discovery privacy assertion, independent public/private browser sessions, invite URL sanitation, reconnecting-seat display and 360px overflow/touch-target checks.

- [ ] **Step 5: Review the final diff and documentation accuracy**

Run:

```powershell
git diff --check
git status --short
git diff --stat
git diff -- README.md docs/implementation.md docs/verification.md
```

Expected: no whitespace errors; only milestone files are changed; documentation matches verified behavior and output.

- [ ] **Step 6: Commit documentation and verification evidence**

```powershell
git add README.md docs/implementation.md docs/verification.md
git commit -m "docs: explain public and private tables"
```

- [ ] **Step 7: Verify the committed tree**

Run:

```powershell
git status --short
git log -5 --oneline
```

Expected: clean status and the five milestone commits visible above the approved specification commit `99c74e6`.
