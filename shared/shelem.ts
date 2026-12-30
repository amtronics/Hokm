import { createDeck, winningPlay } from './rules';
import { SUITS, type Card, type PlayedCard, type Seat, type Suit, type Team } from './types';

export type Action =
  | { type: 'bid'; amount: number }
  | { type: 'pass' }
  | { type: 'bury'; cardId: string }
  | { type: 'trump'; suit: Suit }
  | { type: 'play'; cardId: string };

export interface State {
  phase: 'bid' | 'bury' | 'trump' | 'play' | 'done';
  turn: Seat;
  hands: Card[][];
  kitty: Card[];
  buried: Card[];
  bid: number;
  declarer: Seat | null;
  passed: boolean[];
  trump: Suit | null;
  trick: PlayedCard[];
  lastTrick: { plays: PlayedCard[]; winner: Seat; points: number } | null;
  tricks: [number, number];
  /** Captured points, including the buried pile. Scores are settled after trick 12. */
  points: [number, number];
  scores: [number, number];
}

const team = (seat: Seat): Team => (seat % 2) as Team;
const next = (seat: Seat): Seat => ((seat + 1) % 4) as Seat;
const bonus = (card: Card) => card.rank === 5 ? 5 : card.rank === 10 || card.rank === 14 ? 10 : 0;
export const pilePoints = (cards: Card[]) => 5 + cards.reduce((sum, card) => sum + bonus(card), 0);

export function start(deck: Card[]): State {
  const expected = new Set(createDeck().map(card => card.id));
  if (deck.length !== 52 || deck.some(c => !Number.isInteger(c.rank)
      || c.id !== c.suit + '-' + c.rank || !expected.delete(c.id)) || expected.size) {
    throw new Error('A complete, unique 52-card deck is required.');
  }
  const cards = deck.map(card => ({ ...card }));
  return {
    phase: 'bid', turn: 0, hands: [0, 12, 24, 36].map(i => cards.slice(i, i + 12)),
    kitty: cards.slice(48), buried: [], bid: 0, declarer: null, passed: [false, false, false, false],
    trump: null, trick: [], lastTrick: null, tricks: [0, 0], points: [0, 0], scores: [0, 0],
  };
}

function playable(state: State) {
  const hand = state.hands[state.turn];
  const following = hand.filter(card => card.suit === state.trick[0]?.card.suit);
  return following.length ? following : hand;
}

export function legal(state: State): Action[] {
  switch (state.phase) {
    case 'bid': {
      const choices: Action[] = [];
      for (let amount = Math.max(100, state.bid + 5); amount <= 165; amount += 5) {
        choices.push({ type: 'bid', amount });
      }
      return [...choices, { type: 'pass' }];
    }
    case 'bury': return state.hands[state.turn].map(card => ({ type: 'bury', cardId: card.id }));
    case 'trump': return SUITS.map(suit => ({ type: 'trump', suit }));
    case 'play': return playable(state).map(card => ({ type: 'play', cardId: card.id }));
    case 'done': return [];
  }
}

function matches(candidate: Action, action: Action) {
  switch (candidate.type) {
    case 'bid': return action.type === 'bid' && action.amount === candidate.amount;
    case 'pass': return action.type === 'pass';
    case 'bury':
    case 'play': return action.type === candidate.type && action.cardId === candidate.cardId;
    case 'trump': return action.type === 'trump' && action.suit === candidate.suit;
  }
}

function advanceAuction(state: State) {
  if (state.passed.every(Boolean)) {
    // House rule for an all-pass auction. The opening seat must take the minimum.
    state.declarer = 0;
    state.passed[0] = false;
    state.bid = 100;
  }
  if (state.bid === 165 || (state.declarer !== null && state.passed.filter(Boolean).length === 3)) {
    state.phase = 'bury';
    state.turn = state.declarer!;
    state.hands[state.turn].push(...state.kitty);
    state.kitty = [];
    return;
  }
  do { state.turn = next(state.turn); } while (state.passed[state.turn] || state.turn === state.declarer);
}

export function apply(state: State, action: Action): State {
  if (!legal(state).some(candidate => matches(candidate, action))) {
    throw new Error('Illegal Shelem action.');
  }
  const result = structuredClone(state);
  const seat = state.turn;
  if (action.type === 'bid' || action.type === 'pass') {
    if (action.type === 'bid') {
      result.bid = action.amount;
      result.declarer = seat;
    } else {
      result.passed[seat] = true;
    }
    advanceAuction(result);
    return result;
  }
  if (action.type === 'trump') {
    result.trump = action.suit;
    result.phase = 'play';
    return result;
  }
  const hand = result.hands[seat];
  const [card] = hand.splice(hand.findIndex(c => c.id === action.cardId), 1);
  if (action.type === 'bury') {
    result.buried.push(card);
    if (result.buried.length === 4) {
      result.points[team(seat)] = pilePoints(result.buried);
      result.phase = 'trump';
    }
    return result;
  }
  result.trick.push({ seat, card });
  result.turn = next(seat);
  if (result.trick.length < 4) return result;

  const winner = winningPlay(result.trick, result.trump)!.seat;
  const points = pilePoints(result.trick.map(play => play.card));
  result.lastTrick = { plays: result.trick, winner, points };
  result.points[team(winner)] += points;
  result.tricks[team(winner)]++;
  result.turn = winner;
  result.trick = [];
  if (result.tricks[0] + result.tricks[1] === 12) {
    result.phase = 'done';
    const bidder = team(result.declarer!);
    result.scores = [...result.points];
    if (result.points[bidder] < result.bid) result.scores[bidder] = -result.bid;
  }
  return result;
}

function strongestSuit(hand: Card[]): Suit {
  const strength = (suit: Suit) => hand.reduce((sum, card) =>
    sum + (card.suit === suit ? 4 + Math.max(0, card.rank - 10) : 0), 0);
  return [...SUITS].sort((a, b) => strength(b) - strength(a))[0];
}

/** Decisions use only the acting hand and public bids, trump and trick. */
export function bot(state: State): Action {
  if (state.phase === 'done') throw new Error('The deal has ended.');
  const seat = state.turn;
  const hand = state.hands[seat];
  const suit = strongestSuit(hand);
  if (state.phase === 'bid') {
    if (state.declarer !== null && team(state.declarer) === team(seat)) return { type: 'pass' };
    const high = hand.reduce((sum, card) => sum + Math.max(0, card.rank - 11), 0);
    const length = hand.filter(card => card.suit === suit).length;
    const limit = 65 + high * 3 + length * 4;
    const amount = Math.max(100, state.bid + 5);
    return amount <= limit ? { type: 'bid', amount } : { type: 'pass' };
  }
  if (state.phase === 'bury') {
    // Secure vulnerable point cards, spare the long suit and likely winners.
    const value = (card: Card) => (card.suit === suit ? 25 : 0)
      + (card.rank >= 13 ? 20 : 0) + card.rank - bonus(card);
    const [discard] = [...hand].sort((a, b) => value(a) - value(b));
    return { type: 'bury', cardId: discard.id };
  }
  if (state.phase === 'trump') return { type: 'trump', suit };

  const choices = [...playable(state)];
  const best = winningPlay(state.trick, state.trump);
  const play = (card: Card): Action => ({ type: 'play', cardId: card.id });
  if (!best) {
    const lead = (card: Card) => card.rank + (card.suit === state.trump ? 1 : 0) - (card.rank === 10 ? 4 : 0);
    return play(choices.sort((a, b) => lead(b) - lead(a))[0]);
  }
  const cost = (card: Card) => card.rank + (card.suit === state.trump ? 20 : 0);
  if (team(best.seat) !== team(seat)) {
    const winner = choices.sort((a, b) => cost(a) - cost(b)).find(card =>
      winningPlay([best, { seat, card }], state.trump)?.seat === seat);
    if (winner) return play(winner);
  }
  // Feed points to a partner taking the trick. Otherwise protect scoring cards.
  const feed = team(best.seat) === team(seat) && (state.trick.length === 3 || best.card.rank === 14);
  const discard = (card: Card) => cost(card) + (feed ? -2 : 2) * bonus(card);
  return play(choices.sort((a, b) => discard(a) - discard(b))[0]);
}
