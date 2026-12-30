import type { PlayerView, RoomView, Seat } from '../shared/types';
import { isolate } from './Label';
import { useLanguage } from './Language';

export function useHokmLanguage() {
  const language = useLanguage();
  const { fa, number, t } = language;

  function playerName(player: PlayerView) {
    // Only server-generated names are translatable. A human may also be named "Bot 2".
    if (!fa || player.kind !== 'bot') return player.name;
    const suffix = / \((\d+)\)$/.exec(player.name)?.[1];
    return `ربات ${number(player.seat + 1)}${suffix ? ` (${number(Number(suffix))})` : ''}`;
  }

  function seatName(state: RoomView, seat: Seat) {
    const player = state.players.find(candidate => candidate.seat === seat);
    return isolate(player ? playerName(player) : `${t('Seat', 'صندلی')} ${number(seat + 1)}`);
  }

  return { ...language, playerName, seatName };
}
