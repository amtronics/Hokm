import type { PlayerView, Seat } from '../shared/types';
import { tablePosition } from './table-layout';

interface PlayerSeatProps {
  player: PlayerView;
  selfSeat: Seat;
  hakem: Seat;
  isTurn: boolean;
  cardCount: number;
}

export function PlayerSeat({ player, selfSeat, hakem, isTurn, cardCount }: PlayerSeatProps) {
  const isSelf = player.seat === selfSeat;
  const partner = !isSelf && player.seat % 2 === selfSeat % 2;
  return (
    <div className={`player player--${tablePosition(player.seat, selfSeat)}${isTurn ? ' player--turn' : ''}`} data-seat={player.seat}>
      <span className="player-avatar" aria-hidden="true">{player.name.slice(0, 1).toUpperCase()}</span>
      <strong>{player.name}{player.kind === 'bot' ? ' (bot)' : isSelf ? ' (you)' : ''}</strong>
      <span className="player-team">{partner ? 'Partner' : `Team ${player.seat % 2 + 1}`} · Seat {player.seat + 1}</span>
      <span className="player-count" aria-label={`${player.name}: ${cardCount} cards`}>
        {!isSelf && cardCount > 0 && <span className="card-back" aria-hidden="true" />}
        {cardCount} cards
      </span>
      {player.kind === 'bot' && player.replacedPlayerName !== undefined && <span className="player-tag">Replaced {player.replacedPlayerName}</span>}
      {player.seat === hakem && <span className="player-tag">Hakem</span>}
      {!player.connected ? <span className="player-tag">Disconnected</span> : isTurn && <span className="player-tag player-tag--turn">{isSelf ? 'Your turn' : 'Playing'}</span>}
    </div>
  );
}
