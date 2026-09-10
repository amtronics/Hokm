import type { Action } from '../shared/protocol';
import { SUITS, type PlayedCard, type RoomView, type Suit } from '../shared/types';
import { Card } from './Card';
import { Hand } from './Hand';
import { Label } from './Label';
import { PlayerSeat } from './PlayerSeat';
import { tablePosition } from './table-layout';
import { TEAM_CLASSES, TEAM_NAMES, teamForSeat } from './teams';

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

function PlayerCards({ plays, state, spatial = false }: { plays: PlayedCard[]; state: RoomView; spatial?: boolean }) {
  if (plays.length === 0) return <p className="table-empty"><span aria-hidden="true">♠</span>No cards played yet.<small>Play moves anticlockwise</small></p>;
  return (
    <div className={spatial ? 'trick-cards' : 'played-cards'}>
      {plays.map((play) => {
        const player = state.players.find((candidate) => candidate.seat === play.seat);
        const teamClass = TEAM_CLASSES[teamForSeat(play.seat)];
        return (
          <div className={`played-card${spatial ? ` played-card--${tablePosition(play.seat, state.selfSeat)}` : ` ${teamClass}`}`} data-seat={play.seat} key={`${play.seat}-${play.card.id}`}>
            <span className={spatial ? 'sr-only' : 'played-card-player'}>{!spatial && <span className="team-dot" aria-hidden="true" />}{player?.name ?? `Seat ${play.seat + 1}`}</span>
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
  const blocked = pending || disconnected || state.pausedUntil !== null || state.playPaused || Boolean(state.endedReason);
  const playerName = (seat: number) => state.players.find((player) => player.seat === seat)?.name ?? `Seat ${seat + 1}`;
  const activeGame = game.phase !== 'matchEnd';
  const takingTurns = !blocked && (game.phase === 'playing' || game.phase === 'trump');
  const yourTurn = takingTurns && game.turn === state.selfSeat;
  const resolvingTrick = state.playPaused && game.trick.length === 0 && game.lastTrick !== null;
  const currentPlays = resolvingTrick ? game.lastTrick!.plays : game.trick;
  const leave = () => {
    if (!activeGame || typeof window === 'undefined' || window.confirm('A bot will take over your seat. You cannot rejoin this match. Leave room?')) {
      onLeave();
    }
  };

  return (
    <main className="shell shell--table">
      <header className="room-header">
        <div>
          <p className="eyebrow">Room {state.code} - Hand {game.handNumber}</p>
          <h1><Label text="Hokm table" /></h1>
        </div>
        <button type="button" className="secondary" onClick={leave} disabled={pending}>Leave room</button>
      </header>

      {state.pausedUntil !== null && (
        <section className="notice" role="status">
          <strong>Game paused while a player reconnects.</strong>
          <span> A bot takes over each missing seat when its reconnect window expires. Play resumes when all reconnect windows are resolved.</span>
          <span> Next deadline: {new Date(state.pausedUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</span>
        </section>
      )}
      {state.endedReason && <p className="notice notice--error" role="alert">{state.endedReason}</p>}

      <section className="scoreboard" aria-label="Game status">
        <div className="team-score team--blue"><span><span className="team-dot" aria-hidden="true" />Blue · <Label text={state.selfSeat % 2 === 0 ? 'Your team' : 'Opponents'} /></span><strong>{game.scores[0]} <small><Label text="points" /></small></strong><span>{game.tricks[0]} / 7 <Label text="tricks" /></span></div>
        <div className="trump-status"><Label text="Trump" /><strong className={game.trump ? `suit--${game.trump}` : undefined}>{game.trump ? suitSymbols[game.trump] : '—'}</strong><span>{game.trump ? <Label text={game.trump} /> : 'Not chosen'}</span></div>
        <div className="team-score team--orange"><span><span className="team-dot" aria-hidden="true" />Orange · <Label text={state.selfSeat % 2 === 1 ? 'Your team' : 'Opponents'} /></span><strong>{game.scores[1]} <small><Label text="points" /></small></strong><span>{game.tricks[1]} / 7 <Label text="tricks" /></span></div>
      </section>

      {resolvingTrick ? <p className="turn-notice" role="status">Resolving trick…</p> : <p className={`turn-notice${yourTurn ? ' turn-notice--yours' : ''}`} role="status">
        {blocked ? (pending ? 'Sending your move…' : 'Play is paused') : game.phase === 'trump' ? (yourTurn ? 'Choose trump from your first five cards' : `${playerName(game.hakem)} is choosing trump`) : game.phase === 'playing' ? (yourTurn ? <><Label text="Your turn" /> &middot; Choose a card below</> : `${playerName(game.turn)} is playing`) : 'Hand complete'}
      </p>}

      <section className="felt-table" aria-label="Players and current trick">
        {state.players.map((player) => (
          <PlayerSeat key={player.id} player={player} selfSeat={state.selfSeat} hakem={game.hakem} isTurn={takingTurns && player.seat === game.turn} cardCount={player.seat === state.selfSeat ? game.hand.length : player.cardCount} />
        ))}
        <section className="current-trick" aria-labelledby="current-trick-title">
          <h2 id="current-trick-title" className="sr-only"><Label text="Current trick" /></h2>
          <PlayerCards plays={currentPlays} state={state} spatial />
        </section>
      </section>

      {game.phase === 'trump' && (
        <section className="trump-picker" aria-labelledby="trump-title">
          <h2 id="trump-title"><Label text="Choose trump" /></h2>
          {state.selfSeat !== game.hakem && <p className="hint">Waiting for {playerName(game.hakem)} to choose.</p>}
          <div className="trump-buttons">
            {SUITS.map((suit) => (
              <button
                type="button"
                key={suit}
                className={`trump-choice suit--${suit}`}
                aria-label={`Choose ${suit} as trump`}
                disabled={blocked || state.selfSeat !== game.hakem || game.turn !== state.selfSeat}
                onClick={() => onCommand({ type: 'trump', suit })}
              >
                <span aria-hidden="true">{suitSymbols[suit]}</span> <Label text={suit} />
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

        <section className="previous-trick" aria-labelledby="previous-trick-title">
          <h2 id="previous-trick-title"><Label text="Previous trick" /></h2>
          {game.lastTrick && !resolvingTrick ? (
            <>
              <p className="hint">Won by {playerName(game.lastTrick.winner)}</p>
              <details><summary>View the four cards</summary><PlayerCards plays={game.lastTrick.plays} state={state} /></details>
            </>
          ) : <p className="hint">No previous trick.</p>}
        </section>

      {game.phase === 'handEnd' && !state.playPaused && (
        <section className="result" role="status">
          <h2>Hand complete</h2>
          <p>{TEAM_NAMES[game.handWinner ?? 0]} won {game.handPoints} point{game.handPoints === 1 ? '' : 's'}.</p>
          {isHost ? <button type="button" disabled={blocked} onClick={() => onCommand({ type: 'next' })}><Label text="Next hand" /></button> : <p>Waiting for the host.</p>}
        </section>
      )}

      {game.phase === 'matchEnd' && !state.playPaused && (
        <section className="result" role="status">
          <h2>{TEAM_NAMES[game.winner ?? 0]} wins the match</h2>
          {isHost ? <button type="button" disabled={blocked} onClick={() => onCommand({ type: 'rematch' })}><Label text="Play again" /></button> : <p>Waiting for the host.</p>}
        </section>
      )}
    </main>
  );
}
