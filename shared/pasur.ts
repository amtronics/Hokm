import { createDeck } from './rules';
import type { Card } from './types';

type Seat = 0 | 1;
export interface Action {
  cardId: string;
  /** Exactly one legal set of table cards, or empty when this card cannot capture. */
  take: string[];
}
export interface State {
  phase: 'playing' | 'done';
  turn: Seat;
  hands: Card[][];
  deck: Card[];
  table: Card[];
  captured: Card[][];
  surs: [number, number];
  scores: [number, number];
  lastCapture: Seat | null;
}

export function start(deck: Card[]): State {
  const expected = new Set(createDeck().map(card => card.id));
  if (deck.length !== 52 || deck.some(card => !expected.delete(card.id)
      || card.id !== card.suit + '-' + card.rank || !Number.isInteger(card.rank))) {
    throw new Error('A complete, unique 52-card deck is required.');
  }
  const stock = deck.map(card => ({ ...card }));
  const hands = [stock.splice(0, 4), stock.splice(0, 4)];
  const table: Card[] = [];
  // A jack may be held or played, but never starts on the table.
  while (table.length < 4) {
    const card = stock.shift()!;
    if (card.rank === 11) stock.push(card);
    else table.push(card);
  }
  return {
    phase: 'playing', turn: 0, hands, table, deck: stock, captured: [[], []],
    surs: [0, 0], scores: [0, 0], lastCapture: null,
  };
}

const value = (card: Card) => card.rank === 14 ? 1 : card.rank;

function captures(card: Card, table: Card[]): string[][] {
  if (card.rank === 11) {
    return [table.filter(other => value(other) <= 11).map(other => other.id)];
  }
  if (card.rank === 12 || card.rank === 13) {
    return table.filter(other => other.rank === card.rank).map(other => [other.id]);
  }
  const sets: string[][] = [];
  const search = (from: number, need: number, chosen: string[]) => {
    for (let i = from; i < table.length; i++) {
      const remaining = need - value(table[i]);
      if (remaining < 0) continue;
      const next = [...chosen, table[i].id];
      if (remaining === 0) sets.push(next);
      else search(i + 1, remaining, next);
    }
  };
  search(0, 11 - value(card), []);
  return sets;
}

export function legal(state: State): Action[] {
  if (state.phase === 'done') return [];
  return state.hands[state.turn].flatMap(card => {
    const options = captures(card, state.table);
    if (!options.length) return [{ cardId: card.id, take: [] }];
    return options.map(take => ({ cardId: card.id, take }));
  });
}

export function breakdown(cards: Card[], surs: number) {
  return {
    acesAndJacks: cards.filter(card => card.rank === 11 || card.rank === 14).length,
    twoClubs: cards.some(card => card.id === 'clubs-2') ? 2 : 0,
    tenDiamonds: cards.some(card => card.id === 'diamonds-10') ? 3 : 0,
    majority: cards.filter(card => card.suit === 'clubs').length >= 7 ? 7 : 0,
    sweeps: 5 * surs,
  };
}

export function score(cards: Card[], surs: number): number {
  return Object.values(breakdown(cards, surs)).reduce((sum, points) => sum + points, 0);
}

function earnsSur(card: Card, take: string[], tableSize: number, finalPlay: boolean) {
  return !finalPlay && card.rank !== 11 && take.length > 0 && take.length === tableSize;
}

export function apply(state: State, action: Action): State {
  if (!Array.isArray(action.take) || !legal(state).some(move =>
    move.cardId === action.cardId && move.take.length === action.take.length
    && move.take.every(id => action.take.includes(id)))) {
    throw new Error('Illegal Pasur move.');
  }
  const next = structuredClone(state);
  const seat = state.turn;
  const hand = next.hands[seat];
  const [card] = hand.splice(hand.findIndex(c => c.id === action.cardId), 1);
  const exhausted = next.hands.every(cards => cards.length === 0);
  const finalPlay = exhausted && !next.deck.length;
  if (action.take.length) {
    if (earnsSur(card, action.take, next.table.length, finalPlay)) next.surs[seat]++;
    next.captured[seat].push(card, ...next.table.filter(c => action.take.includes(c.id)));
    next.table = next.table.filter(c => !action.take.includes(c.id));
    next.lastCapture = seat;
  } else {
    next.table.push(card);
  }

  next.turn = seat === 0 ? 1 : 0;
  if (finalPlay) {
    // At least one capture is guaranteed in a complete deck (e.g. the kings).
    next.captured[next.lastCapture!].push(...next.table);
    next.table = [];
    next.phase = 'done';
  } else if (exhausted) {
    next.hands = [next.deck.splice(0, 4), next.deck.splice(0, 4)];
  }
  next.scores = [score(next.captured[0], next.surs[0]), score(next.captured[1], next.surs[1])];
  return next;
}

/** Prefer immediate points and clubs still needed for the majority. Keep a jack in reserve. */
export function bot(state: State): Action {
  const moves = legal(state);
  if (!moves.length) throw new Error('The Pasur deal has finished.');
  const hand = state.hands[state.turn];
  const pile = state.captured[state.turn];
  const heldClubs = pile.filter(card => card.suit === 'clubs').length;
  const evaluate = (move: Action) => {
    const card = hand.find(c => c.id === move.cardId)!;
    const reserve = card.rank === 11 ? 0.6 : 0;
    if (!move.take.length) {
      return -score([card], 0) - (card.suit === 'clubs' ? 0.5 : 0) - reserve;
    }
    const won = [card, ...state.table.filter(c => move.take.includes(c.id))];
    const clubs = won.filter(c => c.suit === 'clubs').length;
    const finalPlay = state.turn === 1 && hand.length === 1 && !state.deck.length;
    const sur = earnsSur(card, move.take, state.table.length, finalPlay) ? 5 : 0;
    const points = score([...pile, ...won], 0) - score(pile, 0);
    return points + sur + (heldClubs < 7 ? clubs * 0.8 : 0) + won.length * 0.1 - reserve;
  };
  return moves.map(move => ({ move, value: evaluate(move) }))
    .reduce((best, option) => option.value > best.value ? option : best).move;
}
