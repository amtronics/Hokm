import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Action, ClientEvents, Credentials, EmptyReply, Reply, ServerEvents, TablesReply } from '../shared/protocol';
import type { PublicTableSummary, RoomVisibility, RoomView } from '../shared/types';

const STORAGE_KEY = 'hokm.credentials';
const ACK_TIMEOUT_MS = 5_000;
type GameSocket = Socket<ServerEvents, ClientEvents>;
type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'replaced';

let sharedSocket: GameSocket | null = null;

function getSocket(): GameSocket {
  sharedSocket ??= io({ autoConnect: false });
  return sharedSocket;
}

function readCredentials(): Credentials | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object'
      && parsed !== null
      && typeof (parsed as Credentials).code === 'string'
      && typeof (parsed as Credentials).token === 'string'
    ) return parsed as Credentials;
  } catch {
    // Storage can be unavailable or contain malformed data.
  }
  return null;
}

function saveCredentials(credentials: Credentials | null): void {
  try {
    if (credentials) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(credentials));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // A room remains usable when session storage is blocked, but reload resume will not be available.
  }
}

async function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const field = document.createElement('textarea');
  field.value = value;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand('copy');
  field.remove();
  if (!copied) throw new Error('Copy unavailable');
}

function clearInviteFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    window.history.replaceState({}, '', window.location.pathname || '/');
  } catch {
    // A browser history restriction must not invalidate an acknowledged room entry.
  }
}

function requestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

type SocketRequest =
  | { event: 'create'; input: { name: string; visibility: RoomVisibility } }
  | { event: 'join'; input: { name: string; code: string } }
  | { event: 'resume'; input: Credentials }
  | { event: 'resumeBrowser'; input: Record<string, never> }
  | { event: 'command'; input: Parameters<ClientEvents['command']>[0] }
  | { event: 'leave' };

type DiscoveryEvent = 'watchTables' | 'unwatchTables';

function emitWithTimeout(socket: GameSocket, request: SocketRequest, onLateReply?: (reply: Reply) => void): Promise<Reply> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timedOut = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        timedOut = true;
        reject(new Error('The server did not confirm the request.'));
      }
    }, ACK_TIMEOUT_MS);
    const ack = (reply: Reply) => {
      if (timedOut) {
        onLateReply?.(reply);
        return;
      }
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(reply);
    };

    switch (request.event) {
      case 'create': socket.emit('create', request.input, ack); break;
      case 'join': socket.emit('join', request.input, ack); break;
      case 'resume': socket.emit('resume', request.input, ack); break;
      case 'resumeBrowser': socket.emit('resumeBrowser', request.input, ack); break;
      case 'command': socket.emit('command', request.input, ack); break;
      case 'leave': socket.emit('leave', ack); break;
    }
  });
}

function emitDiscoveryWithTimeout(socket: GameSocket, event: DiscoveryEvent, onReply?: (reply: TablesReply | EmptyReply) => void): Promise<TablesReply | EmptyReply> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('The server did not confirm the request.'));
    }, ACK_TIMEOUT_MS);
    const ack = (reply: TablesReply | EmptyReply) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      onReply?.(reply);
      resolve(reply);
    };

    if (event === 'watchTables') socket.emit('watchTables', {}, ack as (reply: TablesReply) => void);
    else socket.emit('unwatchTables', {}, ack as (reply: EmptyReply) => void);
  });
}

export interface GameController {
  state: RoomView | null;
  connection: ConnectionStatus;
  pending: boolean;
  error: string | null;
  notice: string | null;
  tables: PublicTableSummary[];
  tablesLoading: boolean;
  tablesError: string | null;
  createRoom: (name: string, visibility: RoomVisibility) => Promise<void>;
  joinRoom: (name: string, code: string) => Promise<void>;
  command: (action: Action) => Promise<void>;
  leave: () => Promise<void>;
  copyCode: () => Promise<void>;
  copyInviteLink: () => Promise<void>;
  refreshTables: () => Promise<void>;
  retryConnection: () => void;
  returnHome: () => void;
}

export function useGame(): GameController {
  const [state, setState] = useState<RoomView | null>(null);
  const [connection, setConnection] = useState<ConnectionStatus>('connecting');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tables, setTables] = useState<PublicTableSummary[]>([]);
  const [tablesLoading, setTablesLoading] = useState(true);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const socketRef = useRef<GameSocket | null>(null);
  const stateRef = useRef<RoomView | null>(null);
  const credentialsRef = useRef<Credentials | null>(null);
  const replacedRef = useRef(false);
  const pendingRef = useRef(false);
  const entryOperationRef = useRef(0);
  const enteringRef = useRef(false);
  const lifecycleRef = useRef(0);
  const cookieConfirmationRef = useRef(false);
  const discoveryRequestRef = useRef(0);
  const watchingTablesRef = useRef(false);

  const mergeState = useCallback((incoming?: RoomView) => {
    if (!incoming) return;
    setState((current) => {
      if (current && incoming.revision < current.revision) return current;
      stateRef.current = incoming;
      return incoming;
    });
  }, []);

  const clearRoom = useCallback(() => {
    credentialsRef.current = null;
    stateRef.current = null;
    saveCredentials(null);
    setState(null);
  }, []);

  const refreshTables = useCallback(async () => {
    const socket = socketRef.current;
    if (!socket?.connected || stateRef.current || credentialsRef.current || enteringRef.current) return;
    const lifecycleGeneration = lifecycleRef.current;
    const request = discoveryRequestRef.current + 1;
    discoveryRequestRef.current = request;
    const isCurrent = () => (
      request === discoveryRequestRef.current
      && lifecycleGeneration === lifecycleRef.current
      && socketRef.current === socket
      && !stateRef.current
    );
    setTablesLoading(true);
    setTablesError(null);
    try {
      const reply = await emitDiscoveryWithTimeout(socket, 'watchTables', (snapshot) => {
        if (!isCurrent() || !snapshot.ok || !('tables' in snapshot)) return;
        // Apply in packet order, before later live events or promise continuations.
        watchingTablesRef.current = true;
        setTables(snapshot.tables);
      });
      if (!isCurrent()) return;
      if (!reply.ok || !('tables' in reply)) throw new Error(reply.ok ? 'Incomplete table response.' : reply.error);
    } catch {
      if (isCurrent()) setTablesError('Could not load public tables. Try again.');
    } finally {
      if (isCurrent()) setTablesLoading(false);
    }
  }, []);

  const stopWatchingTables = useCallback(async () => {
    const socket = socketRef.current;
    discoveryRequestRef.current += 1;
    watchingTablesRef.current = false;
    if (!socket?.connected) return;
    try {
      await emitDiscoveryWithTimeout(socket, 'unwatchTables');
    } catch {
      // The room operation remains authoritative even if discovery acknowledgement is delayed.
    }
  }, []);

  const resume = useCallback(async (credentials: Credentials, afterTimeout = false) => {
    const socket = socketRef.current;
    if (!socket?.connected || replacedRef.current) return 'skipped' as const;
    setConnection('connecting');
    try {
      const reply = await emitWithTimeout(socket, { event: 'resume', input: credentials });
      if (!reply.ok) {
        clearRoom();
        setConnection('connected');
        setError(`Could not restore room ${credentials.code}: ${reply.error}`);
        void refreshTables();
        return 'invalid' as const;
      }
      mergeState(reply.state);
      setConnection('connected');
      setError(null);
      setNotice(afterTimeout ? 'Room state resynced after an uncertain request.' : 'Room restored.');
      return 'restored' as const;
    } catch {
      setConnection('disconnected');
      setError('Could not reconnect to the room. The server may be restarting; retry when the connection returns.');
      socket.disconnect();
      return 'offline' as const;
    }
  }, [clearRoom, mergeState, refreshTables]);

  const resumeBrowser = useCallback(async () => {
    const socket = socketRef.current;
    if (!socket?.connected || replacedRef.current) return;
    setConnection('connecting');
    try {
      const reply = await emitWithTimeout(socket, { event: 'resumeBrowser', input: {} });
      if (!reply.ok) {
        setConnection('connected');
        setError(reply.error);
        void refreshTables();
        return;
      }
      if (reply.reconnect) {
        if (cookieConfirmationRef.current) {
          setConnection('disconnected');
          setError('Browser cookies are required to play. Enable cookies, then retry the connection.');
          socket.disconnect();
          return;
        }
        cookieConfirmationRef.current = true;
        socket.disconnect();
        // The first handshake deliberately reconnects with the newly issued cookie.
        setConnection('connecting');
        socket.connect();
        return;
      }
      cookieConfirmationRef.current = false;
      if (!reply.credentials && !reply.state) {
        if (credentialsRef.current) {
          clearRoom();
          setError('Session expired. Please join again.');
        }
        setConnection('connected');
        void refreshTables();
        return;
      }
      if (!reply.credentials || !reply.state) {
        setConnection('connected');
        setError('The server returned an incomplete browser session.');
        return;
      }
      credentialsRef.current = reply.credentials;
      saveCredentials(reply.credentials);
      mergeState(reply.state);
      setConnection('connected');
      setError(null);
      setNotice('Room restored.');
    } catch {
      setConnection('disconnected');
      setError('Could not reconnect to the room. The server may be restarting; retry when the connection returns.');
      socket.disconnect();
    }
  }, [clearRoom, mergeState, refreshTables]);

  useEffect(() => {
    const socket = getSocket();
    socketRef.current = socket;
    credentialsRef.current = readCredentials();

    const onConnect = () => {
      setError(null);
      if (!replacedRef.current) void resumeBrowser();
    };
    const onDisconnect = () => {
      discoveryRequestRef.current += 1;
      watchingTablesRef.current = false;
      setTablesLoading(false);
      if (!replacedRef.current) {
        setConnection('disconnected');
        setNotice(null);
      }
    };
    const onConnectError = () => {
      if (!replacedRef.current) {
        setConnection('disconnected');
        setError('Could not reach the server. Check your connection and retry.');
      }
    };
    const onState = (incoming: RoomView) => mergeState(incoming);
    const onTables = (incoming: PublicTableSummary[]) => {
      if (!watchingTablesRef.current || stateRef.current || credentialsRef.current) return;
      setTables(incoming);
    };
    const onReplaced = () => {
      lifecycleRef.current += 1;
      discoveryRequestRef.current += 1;
      watchingTablesRef.current = false;
      replacedRef.current = true;
      clearRoom();
      setConnection('replaced');
      setError('This seat was restored in another tab. Return home to join or create a different room.');
      socket.disconnect();
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('state', onState);
    socket.on('tables', onTables);
    socket.on('replaced', onReplaced);
    if (!socket.connected) socket.connect();
    else onConnect();

    return () => {
      lifecycleRef.current += 1;
      discoveryRequestRef.current += 1;
      watchingTablesRef.current = false;
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('state', onState);
      socket.off('tables', onTables);
      socket.off('replaced', onReplaced);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [clearRoom, mergeState, refreshTables, resume, resumeBrowser]);

  const enter = useCallback(async (request: Extract<SocketRequest, { event: 'create' | 'join' }>) => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      setError('Still connecting to the server. Please try again.');
      return;
    }
    if (pendingRef.current) return;
    pendingRef.current = true;
    enteringRef.current = true;
    const operation = entryOperationRef.current + 1;
    entryOperationRef.current = operation;
    const generation = lifecycleRef.current + 1;
    lifecycleRef.current = generation;
    setPending(true);
    setError(null);
    setNotice(null);
    let entered = false;
    const isCurrent = () => lifecycleRef.current === generation && socketRef.current === socket && !replacedRef.current;
    let receiveLateReply: (reply: Reply) => void = () => undefined;
    const lateReply = new Promise<Reply>((resolve) => { receiveLateReply = resolve; });
    const accept = (reply: Reply) => {
      if (!isCurrent()) return false;
      if (!reply.ok) {
        clearRoom();
        setConnection('connected');
        setError(reply.error);
        return false;
      } else if (!reply.credentials || !reply.state) {
        clearRoom();
        setConnection('connected');
        setError('The server returned an incomplete room response.');
        return false;
      } else {
        credentialsRef.current = reply.credentials;
        saveCredentials(reply.credentials);
        mergeState(reply.state);
        clearInviteFromUrl();
        setConnection('connected');
        setError(null);
        return true;
      }
    };
    try {
      await stopWatchingTables();
      if (!isCurrent()) return;
      if (!socket.connected || socketRef.current !== socket) {
        setError('Still connecting to the server. Please try again.');
        return;
      }
      const reply = await emitWithTimeout(socket, request, receiveLateReply);
      entered = accept(reply);
    } catch {
      if (!isCurrent()) return;
      setConnection('connecting');
      setError('Server confirmation is delayed. Room controls remain disabled while recovery finishes.');
      const reply = await Promise.race<Reply | null>([
        lateReply,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), ACK_TIMEOUT_MS)),
      ]);
      if (!isCurrent()) return;
      if (reply) {
        entered = accept(reply);
        if (entered) setNotice('Room confirmed after a delayed response.');
      } else {
        lifecycleRef.current += 1;
        clearRoom();
        socket.disconnect();
        setConnection('disconnected');
        setError('The server never confirmed the room request. Retry the connection, then create or join again.');
      }
    } finally {
      if (entryOperationRef.current === operation) {
        enteringRef.current = false;
        pendingRef.current = false;
        setPending(false);
        if (!entered && !replacedRef.current) void refreshTables();
      }
    }
  }, [clearRoom, mergeState, refreshTables, stopWatchingTables]);

  const createRoom = useCallback(async (name: string, visibility: RoomVisibility) => {
    await enter({ event: 'create', input: { name: name.trim(), visibility } });
  }, [enter]);

  const joinRoom = useCallback(async (name: string, code: string) => {
    await enter({ event: 'join', input: { name: name.trim(), code: code.trim().toUpperCase() } });
  }, [enter]);

  const command = useCallback(async (action: Action) => {
    const socket = socketRef.current;
    const current = stateRef.current;
    if (!socket?.connected) {
      setError('Game actions are disabled while disconnected.');
      return;
    }
    if (!current || pendingRef.current || current.pausedUntil !== null) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    setNotice(null);
    const input = { ...action, revision: current.revision, requestId: requestId() } as Parameters<ClientEvents['command']>[0];
    try {
      const reply = await emitWithTimeout(socket, { event: 'command', input });
      if (!reply.ok) setError(reply.error);
      else mergeState(reply.state);
    } catch {
      setError('The command result is uncertain. Resyncing room state without replaying it.');
      const credentials = credentialsRef.current;
      if (credentials) await resume(credentials, true);
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }, [mergeState, resume]);

  const leave = useCallback(async () => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      setError('Reconnect before leaving the room.');
      return;
    }
    if (pendingRef.current) return;
    lifecycleRef.current += 1;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    try {
      const reply = await emitWithTimeout(socket, { event: 'leave' });
      if (!reply.ok) setError(reply.error);
      else {
        clearRoom();
        setNotice('You left the room.');
        void refreshTables();
      }
    } catch {
      setError('Leave confirmation is delayed. Checking your room membership.');
      const credentials = credentialsRef.current;
      if (!credentials) {
        clearRoom();
        setNotice('You are no longer in the room.');
      } else {
        const result = await resume(credentials, true);
        if (result === 'restored') {
          setNotice(null);
          setError('The server did not confirm that you left. You are still in the room.');
        } else if (result === 'invalid') {
          setError(null);
          setNotice('You are no longer in the room.');
        }
      }
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }, [clearRoom, refreshTables, resume]);

  const copyCode = useCallback(async () => {
    const code = stateRef.current?.code;
    if (!code) return;
    try {
      await copyText(code);
      setNotice(`Room code ${code} copied.`);
      setError(null);
    } catch {
      setError(`Could not copy automatically. Room code: ${code}`);
    }
  }, []);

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

  const returnHome = useCallback(() => {
    lifecycleRef.current += 1;
    discoveryRequestRef.current += 1;
    watchingTablesRef.current = false;
    replacedRef.current = false;
    clearRoom();
    setError(null);
    setNotice(null);
    const socket = socketRef.current;
    if (socket && !socket.connected) {
      setConnection('connecting');
      socket.connect();
    } else {
      setConnection('connected');
      void refreshTables();
    }
  }, [clearRoom, refreshTables]);

  const retryConnection = useCallback(() => {
    const socket = socketRef.current;
    if (!socket || replacedRef.current) return;
    cookieConfirmationRef.current = false;
    setConnection('connecting');
    setError(null);
    setNotice(null);
    socket.disconnect();
    socket.connect();
  }, []);

  return {
    state, connection, pending, error, notice,
    tables, tablesLoading, tablesError,
    createRoom, joinRoom, command, leave, copyCode, copyInviteLink, refreshTables,
    retryConnection, returnHome,
  };
}
