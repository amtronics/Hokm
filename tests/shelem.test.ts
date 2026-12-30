import { describe, expect, it } from 'vitest';
import { createDeck } from '../shared/rules';
import { apply, bot, legal, start, type State } from '../shared/shelem';

const deck = createDeck();
const pass = { type: 'pass' } as const;

function playFromFirstSeat(pack = deck) {
  let state = apply(start(pack), { type: 'bid', amount: 100 });
  for (let i = 0; i < 3; i++) state = apply(state, pass);
  for (const card of pack.slice(-4)) state = apply(state, { type: 'bury', cardId: card.id });
  return apply(state, { type: 'trump', suit: 'clubs' });
}

function complete(state: State) {
  for (let i = 0; i < 48; i++) {
    const move = bot(state);
    expect(legal(state)).toContainEqual(move);
    state = apply(state, move);
  }
  expect(state.phase).toBe('done');
  expect(state.hands.flat()).toHaveLength(0);
  expect(legal(state)).toEqual([]);
  expect(state.points[0] + state.points[1]).toBe(165);
  return state;
}

describe('Shelem', () => {
  it('deals four hands and a four-card kitty, and rejects invalid decks and bids', () => {
    expect(() => start(deck.slice(1))).toThrow();
    expect(() => start([...deck.slice(1), deck[1]])).toThrow();
    const state = start(deck);
    const before = structuredClone(state);
    expect(state.hands.map(hand => hand.length)).toEqual([12, 12, 12, 12]);
    expect(state.kitty).toHaveLength(4);
    expect(state.turn).toBe(0);
    expect(state.phase).toBe('bid');
    for (const amount of [95, 101, 170]) expect(() => apply(state, { type: 'bid', amount })).toThrow();
    expect(() => apply(state, { type: 'trump', suit: 'clubs' })).toThrow();
    const raised = apply(state, { type: 'bid', amount: 115 });
    expect(() => apply(raised, { type: 'bid', amount: 115 })).toThrow();
    expect(() => apply(raised, { type: 'bid', amount: 110 })).toThrow();
    expect(state).toEqual(before);
  });

  it('skips players who passed and gives the winning bidder the kitty', () => {
    let state = apply(start(deck), pass);
    state = apply(state, { type: 'bid', amount: 105 });
    state = apply(state, pass);
    state = apply(state, { type: 'bid', amount: 115 });
    expect(state.turn).toBe(1);
    state = apply(state, pass);
    expect(state).toMatchObject({ turn: 3, declarer: 3, bid: 115, phase: 'bury' });
    expect(state.hands.map(hand => hand.length)).toEqual([12, 12, 12, 16]);
    expect(state.hands[3]).toEqual(expect.arrayContaining(deck.slice(-4)));
  });

  it('forces a 100 contract after all pass and requires four owned discards before trump', () => {
    let state = start(deck);
    for (let i = 0; i < 4; i++) state = apply(state, pass);
    expect(state).toMatchObject({ phase: 'bury', declarer: 0, bid: 100, turn: 0 });
    expect(() => apply(state, { type: 'bury', cardId: state.hands[1][0].id })).toThrow();
    const discard = { type: 'bury', cardId: state.hands[0][0].id } as const;
    state = apply(state, discard);
    expect(() => apply(state, discard)).toThrow();
    expect(() => apply(state, { type: 'trump', suit: 'diamonds' })).toThrow();
    for (let i = 0; i < 3; i++) state = apply(state, { type: 'bury', cardId: state.hands[0][0].id });
    expect(state.buried).toHaveLength(4);
    expect(state.phase).toBe('trump');
    expect(state.hands[0]).toHaveLength(12);
    expect(() => apply(state, { type: 'play', cardId: state.hands[0][0].id })).toThrow();
    expect(apply(state, { type: 'trump', suit: 'diamonds' })).toMatchObject({
      phase: 'play', trump: 'diamonds', turn: 0,
    });
  });

  it('forces the led suit, lets void players discard and gives the trick leader the next turn', () => {
    let state = apply(playFromFirstSeat(), { type: 'play', cardId: 'clubs-2' });
    expect(legal(state)).toEqual([{ type: 'play', cardId: 'clubs-14' }]);
    expect(() => apply(state, { type: 'play', cardId: 'diamonds-2' })).toThrow();
    state = apply(state, { type: 'play', cardId: 'clubs-14' });
    expect(legal(state)).toHaveLength(12);
    state = apply(state, { type: 'play', cardId: 'diamonds-14' });
    state = apply(state, { type: 'play', cardId: 'spades-5' });
    expect(state.turn).toBe(1);
    expect(state.points[1]).toBe(30); // Trick, two aces and a five.
  });

  it('awards all 165 points for twelve winning tricks and the buried pile', () => {
    // Each player holds a single suit. Seat zero controls every trump.
    const pack = [...deck.filter(card => card.rank !== 2), ...deck.filter(card => card.rank === 2)];
    const result = complete(playFromFirstSeat(pack));
    expect(result.points).toEqual([165, 0]);
    expect(result.scores).toEqual([165, 0]);
    expect(() => apply(result, pass)).toThrow();
  });

  it('deducts the bid for a broken contract, leaving opponents their earned points', () => {
    // Opponents hold the ace of clubs, so a contract of 165 cannot be made.
    let state = apply(start(deck), { type: 'bid', amount: 165 });
    while (state.phase === 'bid') state = apply(state, pass);
    for (const card of deck.slice(-4)) state = apply(state, { type: 'bury', cardId: card.id });
    const result = complete(apply(state, { type: 'trump', suit: 'clubs' }));
    expect(result.points[1]).toBeGreaterThan(0);
    expect(result.scores).toEqual([-165, result.points[1]]);
  });

  it('plays from auction to score using only legal bot decisions', () => {
    let state = start(deck);
    for (let i = 0; i < 30 && state.phase !== 'play'; i++) {
      const move = bot(state);
      expect(legal(state)).toContainEqual(move);
      state = apply(state, move);
    }
    expect(state.phase).toBe('play');
    complete(state);
  });
});
