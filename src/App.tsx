import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Lobby } from './Lobby';
import { PublicTables } from './PublicTables';
import { Table } from './Table';
import { useGame } from './useGame';
import { Card } from './Card';
import { Label, Message, isolate } from './Label';
import type { RoomVisibility } from '../shared/types';

export function inviteCodeFromSearch(search: string): string {
  const code = new URLSearchParams(search).get('room')?.trim().toUpperCase() ?? '';
  return /^[A-Z2-9]{6}$/.test(code) ? code : '';
}

export function App() {
  const game = useGame();
  const [name, setName] = useState('');
  const [code, setCode] = useState(() =>
    typeof window === 'undefined' ? '' : inviteCodeFromSearch(window.location.search));
  const [visibility, setVisibility] = useState<RoomVisibility>('public');
  const nameInputRef = useRef<HTMLInputElement>(null);
  const validCode = /^[A-Z2-9]{6}$/.test(code);
  const invalidCode = code.length > 0 && !/^[A-Z2-9]{0,6}$/.test(code);

  useEffect(() => {
    if (game.state && !game.pending) setCode('');
  }, [game.state?.code, game.pending]);

  const create = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim()) void game.createRoom(name, visibility);
  };
  const join = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() && validCode) void game.joinRoom(name, code);
  };
  const joinPublicTable = (tableCode: string) => {
    setCode(tableCode);
    if (name.trim()) void game.joinRoom(name, tableCode);
    else nameInputRef.current?.focus();
  };

  if (game.connection === 'replaced') {
    return (
      <main className="shell shell--home">
        <h1><Label text="Seat opened elsewhere" /></h1>
        <p><Label text="This room seat is active in another tab." /></p>
        <button type="button" onClick={game.returnHome}><Label text="Return home" /></button>
        <ConnectionStatus error={game.error} notice={game.notice} connection={game.connection} onRetry={game.retryConnection} />
      </main>
    );
  }

  if (game.state) {
    return (
      <>
        {game.state.game
          ? <Table state={game.state} pending={game.pending} disconnected={game.connection !== 'connected'} onCommand={(action) => void game.command(action)} onLeave={() => void game.leave()} />
          : <Lobby state={game.state} pending={game.pending} onCommand={(action) => void game.command(action)} onLeave={() => void game.leave()} onCopyCode={() => void game.copyCode()} onCopyInviteLink={() => void game.copyInviteLink()} />}
        <ConnectionStatus error={game.error} notice={game.notice} connection={game.connection} onRetry={game.retryConnection} />
      </>
    );
  }

  return (
    <main className="shell shell--home">
      <div className="home-layout">
      <header className="home-intro">
        <p className="eyebrow"><Label text="The classic Persian card game" /></p>
        <h1><Label text="Hokm" /></h1>
        <p><Label text="Browse public tables, create a room, or join friends with a code or invite link." /></p>
        <div className="home-cards" aria-hidden="true">
          <Card card={{ id: 'hearts-13', suit: 'hearts', rank: 13 }} readonly />
          <Card card={{ id: 'spades-14', suit: 'spades', rank: 14 }} readonly />
          <Card card={{ id: 'diamonds-12', suit: 'diamonds', rank: 12 }} readonly />
        </div>
        <p className="home-footnote"><Label text="Friends around a table. Or a few clever bots." /></p>
      </header>

      <div className="entry-forms">
        <h2><Label text="Take your seat" /></h2>
        <label><Label text="Your name" /><input
            ref={nameInputRef}
            name="name"
            dir="auto"
            autoComplete="nickname"
            maxLength={24}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        <form onSubmit={create}>
          <fieldset className="visibility-choice">
            <legend><Label text="Room visibility" /></legend>
            <p><Label text="Public tables appear in the list. Private rooms require a code or invite link." /></p>
            <label>
              <input type="radio" name="visibility" value="public" checked={visibility === 'public'} onChange={() => setVisibility('public')} /><Label text="Public" /></label>
            <label>
              <input type="radio" name="visibility" value="private" checked={visibility === 'private'} onChange={() => setVisibility('private')} /><Label text="Private" /></label>
          </fieldset>
          <button type="submit" disabled={game.pending || !name.trim() || game.connection !== 'connected'}><Label text="Create room" /></button>
        </form>

        <form className="join-form" onSubmit={join}>
          <label><Label text="Room code" /><input
              name="code"
              dir="ltr"
              aria-invalid={invalidCode || undefined}
              aria-describedby="room-code-hint"
              autoComplete="off"
              inputMode="text"
              maxLength={6}
              placeholder="ABC234"
              required
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
          </label>
          <p id="room-code-hint" className={invalidCode ? 'hint code-hint code-hint--error' : 'hint code-hint'} aria-live="polite"><Label text="Use 6 English letters (A–Z) or digits (2–9)." fa={`۶ نویسه از حروف انگلیسی (${isolate('A–Z')}) یا ارقام (${isolate('2–9')}) وارد کنید.`} /></p>
          <button type="submit" disabled={game.pending || !name.trim() || !validCode || game.connection !== 'connected'}><Label text="Join room" /></button>
        </form>
        <ConnectionStatus error={game.error} notice={game.notice} connection={game.connection} onRetry={game.retryConnection} revealError />
      </div>
      <PublicTables
        tables={game.tables}
        loading={game.tablesLoading}
        error={game.tablesError}
        disabled={game.pending || game.connection !== 'connected'}
        onJoin={joinPublicTable}
        onRefresh={() => void game.refreshTables()}
      />
      </div>

    </main>
  );
}

export function ConnectionStatus({ error, notice, connection, onRetry, revealError = false }: { error: string | null; notice: string | null; connection: string; onRetry: () => void; revealError?: boolean }) {
  const statusRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!revealError || !error) return;
    statusRef.current?.scrollIntoView({ block: 'nearest' });
    statusRef.current?.focus({ preventScroll: true });
  }, [error, revealError]);

  return (
    <div ref={statusRef} className="status-region" aria-live="polite" aria-atomic="true" tabIndex={revealError && error ? -1 : undefined}>
      {connection === 'connecting' && <p className="notice"><Label text="Connecting to the server..." /></p>}
      {connection === 'disconnected' && <p className="notice notice--error"><Label text="Connection lost. Game actions are disabled while reconnecting." /></p>}
      {error && <p className="notice notice--error"><Message text={error} /></p>}
      {!error && notice && <p className="notice"><Message text={notice} /></p>}
      {connection === 'disconnected' && <button type="button" className="retry-button" onClick={onRetry}><Label text="Retry connection" /></button>}
    </div>
  );
}
