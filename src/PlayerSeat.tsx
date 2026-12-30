import type { PlayerView, Seat } from '../shared/types';
import { tablePosition } from './table-layout';
import { useId } from 'react';
import { Label, AccessibleLabel, isolate } from './Label';
import { messages } from './messages';
import { Icon } from './Icon';
import { TEAM_CLASSES, TEAM_NAMES, teamForSeat } from './teams';

interface PlayerSeatProps {
  player: PlayerView;
  selfSeat: Seat;
  hakem: Seat;
  isTurn: boolean;
  teamTricks: number;
}

export function PlayerSeat({ player, selfSeat, hakem, isTurn, teamTricks }: PlayerSeatProps) {
  const labelId = useId();
  const isSelf = player.seat === selfSeat;
  const partner = !isSelf && player.seat % 2 === selfSeat % 2;
  const team = teamForSeat(player.seat);
  const trickLabel = teamTricks === 1 ? 'trick' : 'tricks';
  return (
    <div className={`player player--${tablePosition(player.seat, selfSeat)} ${TEAM_CLASSES[team]}${isTurn ? ' player--turn' : ''}`} data-seat={player.seat}>
      <span className="sr-only"><Label text={`${TEAM_NAMES[team]} team`} fa={`تیم ${messages[TEAM_NAMES[team]]}`} /></span>
      <span className="player-avatar" aria-hidden="true">{player.name.slice(0, 1).toUpperCase()}</span>
      <strong><bdi dir="auto">{player.name}</bdi> {player.kind === 'bot' ? <Label text="(bot)" fa="(ربات)" /> : isSelf ? <Label text="(you)" fa="(شما)" /> : null}</strong>
      {partner && <span className="player-team"><Label text="Partner" /></span>}
      <span className="player-tricks" aria-labelledby={labelId}>
        <AccessibleLabel id={labelId} en={`${TEAM_NAMES[team]} team, ${teamTricks} ${trickLabel}`} fa={`تیم ${messages[TEAM_NAMES[team]]}، ${teamTricks} دور`} />
        <strong>{teamTricks}</strong> <Label text="Tricks" />
      </span>
      {player.kind === 'bot' && player.replacedPlayerName !== undefined && <span className="player-tag"><Label text={`Replaced ${isolate(player.replacedPlayerName)}`} fa={`جایگزین ${isolate(player.replacedPlayerName)}`} /></span>}
      {player.seat === hakem && <span className="player-tag player-tag--hakem"><Icon name="crown" /><Label text="Hakem" /></span>}
      {!player.connected ? <span className="player-tag"><Label text="Disconnected" /></span> : isTurn && <span className="player-tag player-tag--turn"><Label text={isSelf ? 'Your turn' : 'Playing'} /></span>}
    </div>
  );
}
