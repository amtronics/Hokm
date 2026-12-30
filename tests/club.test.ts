import { describe, expect, it } from 'vitest';
import { recordResult, type Club } from '../src/club';

describe('Local casino history', () => {
  it('grants each win once and keeps losses and draws free', () => {
    const empty: Club = { chips: 1000, history: [] };
    const win = { game: 'hokm' as const, time: 10, id: 'match', scores: [7, 4] as [number, number] };
    const won = recordResult(empty, win);
    expect(empty).toEqual({ chips: 1000, history: [] });
    expect(won).toEqual({ chips: 1100, history: [win] });
    expect(recordResult(won, { ...win, time: 11 })).toEqual(won);
    const loss = recordResult(won, { game: 'shelem', time: 12, id: 'contract', scores: [-120, 75] });
    const draw = recordResult(loss, { game: 'pasur', time: 13, id: 'capture', scores: [10, 10] });
    expect(draw.chips).toBe(1100);
    expect(draw.history.map(row => row.game)).toEqual(['pasur', 'shelem', 'hokm']);
  });

  it('keeps the latest twenty results without losing older rewards', () => {
    let club: Club = { chips: 1000, history: [] };
    for (let i = 1; i <= 21; i++) {
      club = recordResult(club, { game: 'pasur', id: String(i), time: i, scores: [12, 8] });
    }
    expect(club.history).toHaveLength(20);
    expect(club.history[0].id).toBe('21');
    expect(club.history.at(-1)?.id).toBe('2');
    expect(club.chips).toBe(3100);
  });
});
