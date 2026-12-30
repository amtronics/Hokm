import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomView } from '../shared/types';
import { teamForSeat } from './teams';

export type Game = 'hokm' | 'pasur' | 'shelem';
export type Scores = [number, number];
export const WIN_CHIPS = 100;
export const START_CHIPS = 1000;
const CLUB_KEY = 'darbar.club.v1';

interface Result {
  id: string;
  game: Game;
  scores: Scores;
  time: number;
}

export interface Club {
  chips: number;
  history: Result[];
}

function validResult(item: Result): boolean {
  return !!item && typeof item.id === 'string' && item.id.length <= 150
    && ['hokm', 'pasur', 'shelem'].includes(item.game)
    && Number.isSafeInteger(item.time) && item.time > 0 && item.time < 8.64e15
    && Array.isArray(item.scores) && item.scores.length === 2
    && item.scores.every(n => Number.isSafeInteger(n) && Math.abs(n) <= 500);
}

function loadClub(): Club | null {
  try {
    const data = JSON.parse(window.localStorage.getItem(CLUB_KEY) ?? 'null');
    if (data && Number.isSafeInteger(data.chips) && data.chips >= START_CHIPS
      && data.chips <= Number.MAX_SAFE_INTEGER - WIN_CHIPS
      && Array.isArray(data.history) && data.history.length <= 20
      && data.history.every(validResult)) return data;
  } catch {
    // In-memory play also works in private browsing or with unreadable data.
  }
  return null;
}

export function recordResult(club: Club, result: Result): Club {
  if (club.history.some(entry => entry.id === result.id)) return club;
  return {
    chips: club.chips + (result.scores[0] > result.scores[1] ? WIN_CHIPS : 0),
    history: [result, ...club.history.slice(0, 19)],
  };
}

export function useClub(room: RoomView | null) {
  const [club, setClub] = useState<Club>(() => loadClub() ?? { chips: START_CHIPS, history: [] });
  const current = useRef(club);
  const memoryOnly = useRef(false);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== CLUB_KEY || memoryOnly.current) return;
      const stored = loadClub();
      if (stored) {
        current.current = stored;
        setClub(stored);
      }
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const finish = useCallback((game: Game, scores: Scores, id?: string) => {
    const time = Date.now();
    const prior = memoryOnly.current ? current.current : loadClub() ?? current.current;
    const next = recordResult(prior, { game, scores, id: id ?? game + time, time });
    if (next === prior) return;
    current.current = next;
    setClub(next);
    try {
      localStorage.setItem(CLUB_KEY, JSON.stringify(next));
      memoryOnly.current = false;
    } catch {
      memoryOnly.current = true;
    }
  }, []);

  useEffect(() => {
    const match = room?.game;
    if (!room || match?.phase !== 'matchEnd') return;
    // Public plays identify a deal across reconnects, whose room revision changes.
    // No room code, nickname, player ID, credentials or private cards are saved.
    const id = 'hokm-' + match.playedCards.slice(-10).map(play => play.card.id).join('/');
    const team = teamForSeat(room.selfSeat);
    finish('hokm', [match.scores[team], match.scores[1 - team]], id);
  }, [room, finish]);

  return { club, finish };
}
