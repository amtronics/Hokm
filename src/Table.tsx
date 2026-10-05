import type { Action } from '../shared/protocol';
import { SUITS, type PlayedCard, type RoomView, type Suit } from '../shared/types';
import { Card } from './Card';
import { Hand } from './Hand';
import { useId } from 'react';
import { Label, Message, AccessibleLabel, LabeledValue, isolate } from './Label';
import { PlayerSeat } from './PlayerSeat';
import { tablePosition } from './table-layout';
import { TEAM_CLASSES, TEAM_NAMES, teamForSeat } from './teams';
import { messages } from './messages';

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
  if (plays.length === 0) return <p className="table-empty"><span aria-hidden="true">♠</span><Label text="No cards played yet." /><small><Label text="Play moves anticlockwise" /></small></p>;
  return (
    <div className={spatial ? 'trick-cards' : 'played-cards'}>
      {plays.map((play) => {
        const player = state.players.find((candidate) => candidate.seat === play.seat);
        const teamClass = TEAM_CLASSES[teamForSeat(play.seat)];
        return (
          <div className={`played-card${spatial ? ` played-card--${tablePosition(play.seat, state.selfSeat)}` : ` ${teamClass}`}`} data-seat={play.seat} key={`${play.seat}-${play.card.id}`}>
            <span className={spatial ? 'sr-only' : 'played-card-player'}>{!spatial && <span className="team-dot" aria-hidden="true" />}{player ? <bdi dir="auto">{player.name}</bdi> : <Label text={`Seat ${play.seat + 1}`} fa={`صندلی ${play.seat + 1}`} />}</span>
            <Card card={play.card} readonly />
          </div>
        );
      })}
    </div>
  );
}

export function Table({ state, pending, disconnected, onCommand, onLeave }: TableProps) {
  const labelId = useId();
  const game = state.game;
  if (!game) return null;

  const isHost = state.hostId === state.selfId;
  const blocked = pending || disconnected || state.pausedUntil !== null || state.playPaused || Boolean(state.endedReason);
  const playerName = (seat: number, fa = false) => isolate(state.players.find((player) => player.seat === seat)?.name ?? `${fa ? 'صندلی' : 'Seat'} ${seat + 1}`);
  const activeGame = game.phase !== 'matchEnd';
  const takingTurns = !blocked && (game.phase === 'playing' || game.phase === 'trump');
  const yourTurn = takingTurns && game.turn === state.selfSeat;
  const resolvingTrick = state.playPaused && game.trick.length === 0 && game.lastTrick !== null;
  const currentPlays = resolvingTrick ? game.lastTrick!.plays : game.trick;
  const leave = () => {
    const warning = 'A bot will take over your seat. You cannot rejoin this match. Leave room?';
    if (!activeGame || typeof window === 'undefined' || window.confirm(`${warning}\n\n${messages[warning]}`)) {
      onLeave();
    }
  };

  return (
    <main className="shell shell--table">
      <header className="room-header">
        <div>
          <p className="eyebrow room-context"><LabeledValue text="Room" value={state.code} /><LabeledValue text="Hand" value={game.handNumber} /></p>
          <h1><Label text="Hokm table" /></h1>
        </div>
        <button type="button" className="secondary" onClick={leave} disabled={pending}><Label text="Leave room" /></button>
      </header>

      {state.pausedUntil !== null && (
        <section className="notice" role="status">
          <strong><Label text="Game paused while a player reconnects." /></strong>
          <span><Label text="A bot takes over each missing seat when its reconnect window expires. Play resumes when all reconnect windows are resolved." /></span>
          <span><Label text={`Next deadline: ${new Date(state.pausedUntil).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`} fa={`مهلت بعدی: ${new Date(state.pausedUntil).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}`} /></span>
        </section>
      )}
      {state.endedReason && <p className="notice notice--error" role="alert"><Message text={state.endedReason} /></p>}

      <section className="scoreboard" aria-labelledby={`${labelId}-status`}>
        <AccessibleLabel id={`${labelId}-status`} en="Game status" fa="وضعیت بازی" />
        <div className="team-score team--blue"><span><span className="team-dot" aria-hidden="true" /><Label text={`Blue · ${state.selfSeat % 2 === 0 ? 'Your team' : 'Opponents'}`} fa={`آبی · ${state.selfSeat % 2 === 0 ? 'تیم شما' : 'حریفان'}`} /></span><strong>{game.scores[0]} <small><Label text="points" /></small></strong></div>
        <div className="trump-status"><Label text="Trump" /><strong className={game.trump ? `suit--${game.trump}` : undefined}>{game.trump ? suitSymbols[game.trump] : '—'}</strong><span><Label text={game.trump ?? 'Not chosen'} /></span></div>
        <div className="team-score team--orange"><span><span className="team-dot" aria-hidden="true" /><Label text={`Orange · ${state.selfSeat % 2 === 1 ? 'Your team' : 'Opponents'}`} fa={`نارنجی · ${state.selfSeat % 2 === 1 ? 'تیم شما' : 'حریفان'}`} /></span><strong>{game.scores[1]} <small><Label text="points" /></small></strong></div>
      </section>

      {resolvingTrick ? <p className="turn-notice" role="status"><Label text="Resolving trick…" /></p> : <p className={`turn-notice${yourTurn ? ' turn-notice--yours' : ''}`} role="status">
        {blocked ? <Label text={pending ? 'Sending your move…' : 'Play is paused'} />
          : game.phase === 'trump' ? (yourTurn ? <Label text="Choose trump from your first five cards" /> : <Label text={`${playerName(game.hakem)} is choosing trump`} fa={`${playerName(game.hakem, true)} در حال انتخاب حکم است`} />)
          : game.phase === 'playing' ? (yourTurn ? <Label text="Your turn · Choose a card below" fa="نوبت شماست · یکی از کارت‌های زیر را انتخاب کنید" /> : <Label text={`${playerName(game.turn)} is playing`} fa={`${playerName(game.turn, true)} در حال بازی است`} />)
          : <Label text={game.phase === 'matchEnd' ? 'Match complete' : 'Hand complete'} />}
      </p>}

      <section className="felt-table" aria-labelledby={`${labelId}-players`}>
        <AccessibleLabel id={`${labelId}-players`} en="Players and current trick" fa="بازیکنان و دور جاری" />
        {state.players.map((player) => (
          <PlayerSeat key={player.id} player={player} selfSeat={state.selfSeat} hakem={game.hakem} isTurn={takingTurns && player.seat === game.turn} teamTricks={game.tricks[teamForSeat(player.seat)]} />
        ))}
        <section className="current-trick" aria-labelledby="current-trick-title">
          <h2 id="current-trick-title" className="sr-only"><Label text="Current trick" /></h2>
          <PlayerCards plays={currentPlays} state={state} spatial />
        </section>
      </section>

      {game.phase === 'trump' && (
        <section className="trump-picker" aria-labelledby="trump-title">
          <h2 id="trump-title"><Label text="Choose trump" /></h2>
          {state.selfSeat !== game.hakem && <p className="hint"><Label text={`Waiting for ${playerName(game.hakem)} to choose.`} fa={`در انتظار انتخاب حکم توسط ${playerName(game.hakem, true)}.`} /></p>}
          <div className="trump-buttons">
            {SUITS.map((suit) => (
              <button
                type="button"
                key={suit}
                className={`trump-choice suit--${suit}`}
                aria-labelledby={`${labelId}-${suit}`}
                disabled={blocked || state.selfSeat !== game.hakem || game.turn !== state.selfSeat}
                onClick={() => onCommand({ type: 'trump', suit })}
              >
                <AccessibleLabel id={`${labelId}-${suit}`} en={`Choose ${suit} as trump`} fa={`انتخاب ${messages[suit]} به‌عنوان حکم`} />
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
              <p className="hint"><Label text={`Won by ${playerName(game.lastTrick.winner)}`} fa={`برنده: ${playerName(game.lastTrick.winner, true)}`} /></p>
              <details><summary><Label text="View the four cards" /></summary><PlayerCards plays={game.lastTrick.plays} state={state} /></details>
            </>
          ) : <p className="hint"><Label text="No previous trick." /></p>}
        </section>

      {game.phase === 'handEnd' && !state.playPaused && (
        <section className="result" role="status">
          <h2><Label text="Hand complete" /></h2>
          <p><LabeledValue text={`${TEAM_NAMES[game.handWinner ?? 0]} · Points won`} fa={`${messages[TEAM_NAMES[game.handWinner ?? 0]]} · امتیاز کسب‌شده`} value={game.handPoints} /></p>
          {isHost ? <button type="button" disabled={blocked} onClick={() => onCommand({ type: 'next' })}><Label text="Next hand" /></button> : <p><Label text="Waiting for the host." /></p>}
        </section>
      )}

      {game.phase === 'matchEnd' && !state.playPaused && (
        <section className="result" role="status">
          <h2><Label text={`${TEAM_NAMES[game.winner ?? 0]} wins the match`} fa={`تیم ${messages[TEAM_NAMES[game.winner ?? 0]]} برندهٔ بازی شد`} /></h2>
          {isHost ? <button type="button" disabled={blocked} onClick={() => onCommand({ type: 'rematch' })}><Label text="Play again" /></button> : <p><Label text="Waiting for the host." /></p>}
        </section>
      )}
    </main>
  );
}
