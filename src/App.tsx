import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Casino } from './Casino';
import { PasurTable } from './PasurTable';
import { ShelemTable } from './ShelemTable';
import { useClub, type Game, type Scores } from './club';
import { Lobby } from './Lobby';
import { PublicTables } from './PublicTables';
import { Table } from './Table';
import { useGame } from './useGame';
import { HowToPlay } from './HowToPlay';
import { Icon } from './Icon';
import { Label, Message } from './Label';
import { LanguageProvider, LanguageToggle, useLanguage } from './Language';
import type { RoomVisibility } from '../shared/types';

export function inviteCodeFromSearch(search: string): string {
  const code = new URLSearchParams(search).get('room')?.trim().toUpperCase() ?? '';
  return /^[A-Z2-9]{6}$/.test(code) ? code : '';
}

export function App({ initialGame, initialLanguage }: { initialGame?: 'hokm'; initialLanguage?: 'en' | 'fa' }) {
  return (
    <LanguageProvider initialLanguage={initialLanguage}>
      <GameRoutes initialGame={initialGame} />
    </LanguageProvider>
  );
}

function GameRoutes({ initialGame }: { initialGame?: 'hokm' }) {
  const { t, number } = useLanguage();
  const game = useGame();
  const { club, finish } = useClub(game.state);
  const [name, setName] = useState('');
  const [code, setCode] = useState(() =>
    typeof window === 'undefined' ? '' : inviteCodeFromSearch(window.location.search));
  const [screen, setScreen] = useState<Game | 'lobby'>(code || initialGame ? 'hokm' : 'lobby');
  const focusField = useRef<'name' | 'code' | null>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const finishPasur = useCallback((scores: Scores) => finish('pasur', scores), [finish]);
  const finishShelem = useCallback((scores: Scores) => finish('shelem', scores), [finish]);
  const [visibility, setVisibility] = useState<RoomVisibility>('public');
  const nameInputRef = useRef<HTMLInputElement>(null);
  const validCode = /^[A-Z2-9]{6}$/.test(code);
  const invalidCode = code.length > 0 && !/^[A-Z2-9]{0,6}$/.test(code);

  useEffect(() => {
    if (game.state && !game.pending) {
      setCode('');
      setScreen('hokm');
    }
  }, [game.state?.code, game.pending]);

  useEffect(() => {
    if (game.error === 'Session expired. Please join again.') {
      setScreen(current => current === 'lobby' ? 'hokm' : current);
    }
  }, [game.error]);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (screen !== 'hokm') return;
    if (focusField.current === 'name') nameInputRef.current?.focus();
    if (focusField.current === 'code') codeInputRef.current?.focus();
    focusField.current = null;
  }, [screen]);

  function returnToLobby() {
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    url.searchParams.delete('game');
    url.hash = '';
    try { window.history.replaceState({}, '', url); } catch { /* Navigation still works in memory. */ }
    setCode('');
    setScreen('lobby');
  }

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
        <LanguageToggle className="secondary" />
        <h1><Label text="Seat opened elsewhere" /></h1>
        <p><Label text="This room seat is active in another tab." /></p>
        <button type="button" onClick={game.returnHome}><Label text="Return home" /></button>
        <ConnectionStatus error={game.error} notice={game.notice} connection={game.connection} onRetry={game.retryConnection} />
      </main>
    );
  }

  if (game.state) {
    const status = <ConnectionStatus error={game.error} notice={game.notice} connection={game.connection} onRetry={game.retryConnection} />;
    if (!game.state.game) {
      return (
        <Lobby
          state={game.state}
          status={status}
          pending={game.pending}
          onCommand={(action) => void game.command(action)}
          onLeave={() => void game.leave()}
          onCopyCode={() => void game.copyCode()}
          onCopyInviteLink={() => void game.copyInviteLink()}
        />
      );
    }
    return (
      <>
        <Table state={game.state} pending={game.pending} disconnected={game.connection !== 'connected'} onCommand={(action) => void game.command(action)} onLeave={() => void game.leave()} />
        {status}
      </>
    );
  }

  if (screen === 'pasur') return <PasurTable onFinish={finishPasur} onLeave={returnToLobby} />;
  if (screen === 'shelem') return <ShelemTable onFinish={finishShelem} onLeave={returnToLobby} />;
  if (screen === 'lobby') {
    return <Casino club={club} game={game} onPlay={setScreen} onRoom={(field, roomCode = '') => {
      setCode(roomCode);
      focusField.current = field;
      setScreen('hokm');
    }} />;
  }

  return (
    <main className="shell shell--home">
      <div className="home-layout">
      <header className="home-intro">
        <div className="home-cards" aria-hidden="true" />
        <h1><Label text="Hokm" /></h1>
        <p className="subtitle"><Label text="The classic Persian card game" /></p>
        <p className="sr-only"><Label text="Browse public tables, create a room, or join friends with a code or invite link." /></p>
        <div className="home-links">
          <LanguageToggle className="secondary how-to" />
          <button type="button" className="secondary how-to back-to-club" disabled={game.pending} onClick={returnToLobby}>
            <Icon name="back" /><Label text="Back to lobby" fa="بازگشت به سالن" />
          </button>
          <HowToPlay />
          <a href="#public-tables-title">
            <Icon name="people" />
            <Label text="Public tables" fa="میزهای عمومی" />
            {!game.tablesLoading && !game.tablesError && (
              <span className="table-count">{number(game.tables.length)}</span>
            )}
          </a>
        </div>
      </header>

      <div className="entry-forms">
        <h2>
          <Label text="Take your seat" />
          <span className="suit-mark" aria-hidden="true">♣︎<span>♦︎</span>♠︎<span>♥︎</span></span>
        </h2>
        <label><Label text="Your name" /><span className="name-field"><Icon name="user" /><input
            form={code ? 'join-room' : 'create-room'}
            aria-describedby={validCode && !name.trim() ? 'name-hint' : undefined}
            placeholder={t('Nickname', 'نام مستعار')}
            ref={nameInputRef}
            name="name"
            dir="auto"
            autoComplete="nickname"
            maxLength={24}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          /></span>
        </label>
        {validCode && !name.trim() && <p className="hint" id="name-hint" role="status"><Label text="Enter your name to join this room." /></p>}

        <form id="create-room" onSubmit={create}>
          <fieldset className="visibility-choice">
            <legend><Label text="Room visibility" /></legend>
            {(['public', 'private'] as const).map(option => (
              <label key={option}>
                <input type="radio" name="visibility" value={option} checked={visibility === option} onChange={() => setVisibility(option)} />
                <Icon name={option === 'public' ? 'globe' : 'lock'} />
                <Label text={option === 'public' ? 'Public' : 'Private'} />
                <Icon name="check" />
              </label>
            ))}
            <p aria-live="polite"><Label text={visibility === 'public' ? 'Anyone can find and join this table.' : 'Guests need a room code or invite link.'} /></p>
          </fieldset>
          <button type="submit" className={validCode ? 'secondary' : undefined} disabled={game.pending || !name.trim() || game.connection !== 'connected'}><Icon name="plus" /><Label text="Create room" /></button>
        </form>

        <div className="divider"><Label text="or" /></div>
        <form id="join-room" className="join-form" data-complete={validCode} onSubmit={join}>
          <label><Label text="Room code" /><input
              ref={codeInputRef}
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
          <p id="room-code-hint" className={invalidCode ? 'hint code-hint code-hint--error' : 'hint code-hint'} aria-live="polite">
            {validCode && name.trim()
              ? <Label text="Select Join room to use this code." fa="برای استفاده از این کد، «ورود به اتاق» را بزنید." />
              : <Label text="Use 6 English letters (A–Z) or digits (2–9)." fa="با صفحه‌کلید انگلیسی، کد ۶ نویسه‌ای را با حروف انگلیسی یا ارقام ۲ تا ۹ وارد کنید." />}
          </p>
          <button type="submit" className={validCode ? undefined : 'secondary'} disabled={game.pending || !name.trim() || !validCode || game.connection !== 'connected'}><Icon name="enter" /><Label text="Join room" /></button>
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
