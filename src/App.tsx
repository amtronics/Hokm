import { type FormEvent, useState } from 'react';
import { Lobby } from './Lobby';
import { Table } from './Table';
import { useGame } from './useGame';
import { Card } from './Card';

export function App() {
  const game = useGame();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');

  const create = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim()) void game.createRoom(name);
  };
  const join = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() && code.trim()) void game.joinRoom(name, code);
  };

  if (game.connection === 'replaced') {
    return (
      <main className="shell shell--home">
        <h1>Seat opened elsewhere</h1>
        <p>This room seat is active in another tab.</p>
        <button type="button" onClick={game.returnHome}>Return home</button>
        <ConnectionStatus error={game.error} notice={game.notice} connection={game.connection} onRetry={game.retryConnection} />
      </main>
    );
  }

  if (game.state) {
    return (
      <>
        {game.state.game
          ? <Table state={game.state} pending={game.pending} disconnected={game.connection !== 'connected'} onCommand={(action) => void game.command(action)} onLeave={() => void game.leave()} />
          : <Lobby state={game.state} pending={game.pending} onCommand={(action) => void game.command(action)} onLeave={() => void game.leave()} onCopyCode={() => void game.copyCode()} />}
        <ConnectionStatus error={game.error} notice={game.notice} connection={game.connection} onRetry={game.retryConnection} />
      </>
    );
  }

  return (
    <main className="shell shell--home">
      <div className="home-layout">
      <header className="home-intro">
        <p className="eyebrow">The classic Persian card game</p>
        <h1>Hokm</h1>
        <p>Create a private four-player room or join friends with their six-character code.</p>
        <div className="home-cards" aria-hidden="true">
          <Card card={{ id: 'hearts-13', suit: 'hearts', rank: 13 }} readonly />
          <Card card={{ id: 'spades-14', suit: 'spades', rank: 14 }} readonly />
          <Card card={{ id: 'diamonds-12', suit: 'diamonds', rank: 12 }} readonly />
        </div>
        <p className="home-footnote">Friends around a table. Or a few clever bots.</p>
      </header>

      <div className="entry-forms">
        <h2>Take your seat</h2>
        <label>
          Your name
          <input
            name="name"
            autoComplete="nickname"
            maxLength={24}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        <form onSubmit={create}>
          <button type="submit" disabled={game.pending || !name.trim() || game.connection !== 'connected'}>Create room</button>
        </form>

        <form className="join-form" onSubmit={join}>
          <label>
            Room code
            <input
              name="code"
              autoComplete="off"
              inputMode="text"
              maxLength={6}
              pattern="[A-Za-z2-9]{6}"
              placeholder="ABC234"
              required
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
          </label>
          <button type="submit" disabled={game.pending || !name.trim() || code.trim().length !== 6 || game.connection !== 'connected'}>Join room</button>
        </form>
      </div>
      </div>

      <ConnectionStatus error={game.error} notice={game.notice} connection={game.connection} onRetry={game.retryConnection} />
    </main>
  );
}

export function ConnectionStatus({ error, notice, connection, onRetry }: { error: string | null; notice: string | null; connection: string; onRetry: () => void }) {
  return (
    <div className="status-region" aria-live="polite" aria-atomic="true">
      {connection === 'connecting' && <p className="notice">Connecting to the server...</p>}
      {connection === 'disconnected' && <p className="notice notice--error">Connection lost. Game actions are disabled while reconnecting.</p>}
      {error && <p className="notice notice--error">{error}</p>}
      {!error && notice && <p className="notice">{notice}</p>}
      {connection === 'disconnected' && <button type="button" className="retry-button" onClick={onRetry}>Retry connection</button>}
    </div>
  );
}
