import type { Seat, Team } from '../shared/types';

export const TEAM_NAMES: Record<Team, 'Blue' | 'Orange'> = {
  0: 'Blue',
  1: 'Orange',
};

export const TEAM_CLASSES: Record<Team, string> = {
  0: 'team--blue',
  1: 'team--orange',
};

export function teamForSeat(seat: Seat): Team {
  return seat % 2 as Team;
}
