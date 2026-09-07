import type { Seat } from '../shared/types';

export type TablePosition = 'bottom' | 'right' | 'top' | 'left';
const positions: TablePosition[] = ['bottom', 'right', 'top', 'left'];

/** Increasing seat numbers play anticlockwise; the viewer always sits below the table. */
export function tablePosition(seat: Seat, self: Seat): TablePosition {
  return positions[(seat - self + 4) % 4];
}
