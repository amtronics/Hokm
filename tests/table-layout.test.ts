import { describe, expect, it } from 'vitest';
import { tablePosition } from '../src/table-layout';
import type { Seat } from '../shared/types';

describe('table perspective', () => {
  it.each([0, 1, 2, 3] as Seat[])('keeps seat %i below its partner with play moving anticlockwise', (self) => {
    const seat = (offset: number) => ((self + offset) % 4) as Seat;
    expect(tablePosition(self, self)).toBe('bottom');
    expect(tablePosition(seat(1), self)).toBe('right');
    expect(tablePosition(seat(2), self)).toBe('top');
    expect(tablePosition(seat(3), self)).toBe('left');
  });
});
