import type { PlayerView, Seat } from '../shared/types';
import { tablePosition } from './table-layout';
import { Label } from './Label';
import { TEAM_CLASSES, TEAM_NAMES, teamForSeat } from './teams';

interface PlayerSeatProps {
  player: PlayerView;
  selfSeat: Seat;
  hakem: Seat;
  isTurn: boolean;
  teamTricks: number;
}

export function PlayerSeat({ player, selfSeat, hakem, isTurn, teamTricks }: PlayerSeatProps) {
  const isSelf = player.seat === selfSeat;
  const partner = !isSelf && player.seat % 2 === selfSeat % 2;
  const team = teamForSeat(player.seat);
  const trickLabel = teamTricks === 1 ? 'trick' : 'tricks';
  return (
    <div className={`player player--${tablePosition(player.seat, selfSeat)} ${TEAM_CLASSES[team]}${isTurn ? ' player--turn' : ''}`} data-seat={player.seat}>
      <span className="sr-only">{TEAM_NAMES[team]} team</span>
      <span className="player-avatar" aria-hidden="true">{player.name.slice(0, 1).toUpperCase()}</span>
      <strong>{player.name}{player.kind === 'bot' ? ' (bot)' : isSelf ? ' (you)' : ''}</strong>
      {partner && <span className="player-team"><Label text="Partner" /></span>}
      <span className="player-tricks" aria-label={`${TEAM_NAMES[team]} team, ${teamTricks} ${trickLabel}`}>
        <strong>{teamTricks}</strong> <Label text="Tricks" separator=" · " />
      </span>
      {player.kind === 'bot' && player.replacedPlayerName !== undefined && <span className="player-tag">Replaced {player.replacedPlayerName}</span>}
      {player.seat === hakem && <span className="player-tag"><Label text="Hakem" /></span>}
      {!player.connected ? <span className="player-tag">Disconnected</span> : isTurn && <span className="player-tag player-tag--turn">{isSelf ? <Label text="Your turn" /> : 'Playing'}</span>}
    </div>
  );
}
