import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Action, ClientEvents, Credentials, Reply, ServerEvents } from '../shared/protocol';
import type { RoomView } from '../shared/types';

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
  | { event: 'create'; input: { name: string } }
  | { event: 'join'; input: { name: string; code: string } }
  | { event: 'resume'; input: Credentials }
  | { event: 'command'; input: Parameters<ClientEvents['command']>[0] }
  | { event: 'leave' };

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
      case 'command': socket.emit('command', request.input, ack); break;
      case 'leave': socket.emit('leave', ack); break;
    }
  });
}

export interface GameController {
  state: RoomView | null;
  connection: ConnectionStatus;
  pending: boolean;
  error: string | null;
  notice: string | null;
  createRoom: (name: string) => Promise<void>;
  joinRoom: (name: string, code: string) => Promise<void>;
  command: (action: Action) => Promise<void>;
  leave: () => Promise<void>;
  copyCode: () => Promise<void>;
  retryConnection: () => void;
  returnHome: () => void;
}

export function useGame(): GameController {
  const [state, setState] = useState<RoomView | null>(null);
  const [connection, setConnection] = useState<ConnectionStatus>('connecting');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const socketRef = useRef<GameSocket | null>(null);
  const stateRef = useRef<RoomView | null>(null);
  const credentialsRef = useRef<Credentials | null>(null);
  const replacedRef = useRef(false);
  const pendingRef = useRef(false);
  const lifecycleRef = useRef(0);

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
  }, [clearRoom, mergeState]);

  useEffect(() => {
    const socket = getSocket();
    socketRef.current = socket;
    credentialsRef.current = readCredentials();

    const onConnect = () => {
      setError(null);
      const credentials = credentialsRef.current;
      if (credentials && !replacedRef.current) void resume(credentials);
      else setConnection('connected');
    };
    const onDisconnect = () => {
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
    const onReplaced = () => {
      lifecycleRef.current += 1;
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
    socket.on('replaced', onReplaced);
    if (!socket.connected) socket.connect();
    else onConnect();

    return () => {
      lifecycleRef.current += 1;
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('state', onState);
      socket.off('replaced', onReplaced);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [clearRoom, mergeState, resume]);

  const enter = useCallback(async (request: Extract<SocketRequest, { event: 'create' | 'join' }>) => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      setError('Still connecting to the server. Please try again.');
      return;
    }
    if (pendingRef.current) return;
    pendingRef.current = true;
    const generation = lifecycleRef.current + 1;
    lifecycleRef.current = generation;
    setPending(true);
    setError(null);
    setNotice(null);
    let receiveLateReply: (reply: Reply) => void = () => undefined;
    const lateReply = new Promise<Reply>((resolve) => { receiveLateReply = resolve; });
    const isCurrent = () => lifecycleRef.current === generation && socketRef.current === socket && !replacedRef.current;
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
        setConnection('connected');
        setError(null);
        return true;
      }
    };
    try {
      const reply = await emitWithTimeout(socket, request, receiveLateReply);
      accept(reply);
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
        if (accept(reply)) setNotice('Room confirmed after a delayed response.');
      } else {
        lifecycleRef.current += 1;
        clearRoom();
        socket.disconnect();
        setConnection('disconnected');
        setError('The server never confirmed the room request. Retry the connection, then create or join again.');
      }
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }, [clearRoom, mergeState]);

  const createRoom = useCallback(async (name: string) => {
    await enter({ event: 'create', input: { name: name.trim() } });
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
  }, [clearRoom, resume]);

  const copyCode = useCallback(async () => {
    const code = stateRef.current?.code;
    if (!code) return;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(code);
      else {
        const field = document.createElement('textarea');
        field.value = code;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand('copy');
        field.remove();
        if (!copied) throw new Error('Copy unavailable');
      }
      setNotice(`Room code ${code} copied.`);
      setError(null);
    } catch {
      setError(`Could not copy automatically. Room code: ${code}`);
    }
  }, []);

  const returnHome = useCallback(() => {
    lifecycleRef.current += 1;
    replacedRef.current = false;
    clearRoom();
    setError(null);
    setNotice(null);
    const socket = socketRef.current;
    if (socket && !socket.connected) {
      setConnection('connecting');
      socket.connect();
    } else setConnection('connected');
  }, [clearRoom]);

  const retryConnection = useCallback(() => {
    const socket = socketRef.current;
    if (!socket || replacedRef.current) return;
    setConnection('connecting');
    setError(null);
    setNotice(null);
    socket.disconnect();
    socket.connect();
  }, []);

  return { state, connection, pending, error, notice, createRoom, joinRoom, command, leave, copyCode, retryConnection, returnHome };
}
