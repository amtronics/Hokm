import type { Action } from '../shared/protocol';
import { SUITS, type PlayedCard, type RoomView, type Suit } from '../shared/types';
import { Card } from './Card';
import { Hand } from './Hand';

const suitSymbols: Record<Suit, string> = {
  clubs: '\u2663',
  diamonds: '\u2666',
  hearts: '\u2665',
  spades: '\u2660',
};

export interface TableProps {
  state: RoomView;
  pending: boolean;
  disconnected: boolean;
  onCommand: (action: Action) => void;
  onLeave: () => void;
}

function PlayerCards({ plays, state }: { plays: PlayedCard[]; state: RoomView }) {
  if (plays.length === 0) return <p className="hint">No cards played yet.</p>;
  return (
    <div className="played-cards">
      {plays.map((play) => {
        const player = state.players.find((candidate) => candidate.seat === play.seat);
        return (
          <div className="played-card" key={`${play.seat}-${play.card.id}`}>
            <span>{player?.name ?? `Seat ${play.seat + 1}`}</span>
            <Card card={play.card} readonly />
          </div>
        );
      })}
    </div>
  );
}

export function Table({ state, pending, disconnected, onCommand, onLeave }: TableProps) {
  const game = state.game;
  if (!game) return null;

  const isHost = state.hostId === state.selfId;
  const blocked = pending || disconnected || state.pausedUntil !== null || Boolean(state.endedReason);
  const playerName = (seat: number) => state.players.find((player) => player.seat === seat)?.name ?? `Seat ${seat + 1}`;
  const activeGame = game.phase !== 'matchEnd';
  const leave = () => {
    if (!activeGame || typeof window === 'undefined' || window.confirm('Leaving now will end the match for everyone. Leave room?')) {
      onLeave();
    }
  };

  return (
    <main className="shell shell--table">
      <header className="room-header">
        <div>
          <p className="eyebrow">Room {state.code} - Hand {game.handNumber}</p>
          <h1>Hokm table</h1>
        </div>
        <button type="button" className="secondary" onClick={leave} disabled={pending}>Leave room</button>
      </header>

      {state.pausedUntil !== null && (
        <section className="notice" role="status">
          <strong>Game paused while a player reconnects.</strong>
          <span> Deadline: {new Date(state.pausedUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</span>
        </section>
      )}
      {state.endedReason && <p className="notice notice--error" role="alert">{state.endedReason}</p>}

      <section className="scoreboard" aria-label="Game status">
        <div><span>Hakem</span><strong>{playerName(game.hakem)}</strong></div>
        <div><span>Trump</span><strong>{game.trump ? `${suitSymbols[game.trump]} ${game.trump}` : 'Not chosen'}</strong></div>
        <div><span>Turn</span><strong>{playerName(game.turn)}</strong></div>
        <div><span>Match score</span><strong>{game.scores[0]} - {game.scores[1]}</strong></div>
        <div><span>Tricks</span><strong>{game.tricks[0]} - {game.tricks[1]}</strong></div>
      </section>

      {game.phase === 'trump' && (
        <section aria-labelledby="trump-title">
          <h2 id="trump-title">Choose trump</h2>
          {state.selfSeat !== game.hakem && <p className="hint">Waiting for {playerName(game.hakem)} to choose.</p>}
          <div className="trump-buttons">
            {SUITS.map((suit) => (
              <button
                type="button"
                key={suit}
                aria-label={`Choose ${suit} as trump`}
                disabled={blocked || state.selfSeat !== game.hakem || game.turn !== state.selfSeat}
                onClick={() => onCommand({ type: 'trump', suit })}
              >
                <span aria-hidden="true">{suitSymbols[suit]}</span> {suit}
              </button>
            ))}
          </div>
        </section>
      )}

      <Hand
        cards={game.hand}
        legalCardIds={game.legalCardIds}
        canPlay={!blocked && game.phase === 'playing' && game.turn === state.selfSeat}
        pending={pending}
        onPlay={(cardId) => onCommand({ type: 'play', cardId })}
      />

      <section aria-labelledby="players-title">
        <h2 id="players-title">Players</h2>
        <div className="player-grid">
          {state.players.map((player) => (
            <div className={`player${player.seat === game.turn ? ' player--turn' : ''}`} key={player.id}>
              <strong>{player.name}{player.kind === 'bot' ? ' (bot)' : player.id === state.selfId ? ' (you)' : ''}</strong>
              <span>{player.id === state.selfId ? `${game.hand.length} cards` : `${player.name}: ${player.cardCount} cards`}</span>
              <span>Seat {player.seat + 1}{player.seat === game.hakem ? ' - Hakem' : ''}</span>
              {!player.connected && <span>Disconnected</span>}
            </div>
          ))}
        </div>
      </section>

      <div className="tricks-layout">
        <section aria-labelledby="current-trick-title">
          <h2 id="current-trick-title">Current trick</h2>
          <PlayerCards plays={game.trick} state={state} />
        </section>
        <section aria-labelledby="previous-trick-title">
          <h2 id="previous-trick-title">Previous trick</h2>
          {game.lastTrick ? (
            <>
              <p className="hint">Won by {playerName(game.lastTrick.winner)}</p>
              <PlayerCards plays={game.lastTrick.plays} state={state} />
            </>
          ) : <p className="hint">No previous trick.</p>}
        </section>
      </div>

      {game.phase === 'handEnd' && (
        <section className="result" role="status">
          <h2>Hand complete</h2>
          <p>Team {(game.handWinner ?? 0) + 1} won {game.handPoints} point{game.handPoints === 1 ? '' : 's'}.</p>
          {isHost ? <button type="button" disabled={blocked} onClick={() => onCommand({ type: 'next' })}>Next hand</button> : <p>Waiting for the host.</p>}
        </section>
      )}

      {game.phase === 'matchEnd' && (
        <section className="result" role="status">
          <h2>Team {(game.winner ?? 0) + 1} wins the match</h2>
          {isHost ? <button type="button" disabled={blocked} onClick={() => onCommand({ type: 'rematch' })}>Play again</button> : <p>Waiting for the host.</p>}
        </section>
      )}
    </main>
  );
}
