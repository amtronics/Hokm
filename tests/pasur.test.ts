import { describe, expect, it } from 'vitest';
import { apply, bot, legal, score, start, type State } from '../shared/pasur';
import { createDeck } from '../shared/rules';

const deck = createDeck();
const cards = (...ids: string[]) => ids.map(id => deck.find(card => card.id === id)!);

function position(cardId: string, ...onTable: string[]): State {
  return { ...start(deck), hands: [cards(cardId), cards('spades-9')], table: cards(...onTable) };
}

describe('Pasur', () => {
  it('rejects a repeated card and replaces opening jacks without losing them', () => {
    expect(() => start([...deck.slice(1), deck[1]])).toThrow();
    const state = start(deck); // clubs-11 would have been in the initial table cards.
    expect(state.hands.map(hand => hand.length)).toEqual([4, 4]);
    expect(state.table).toHaveLength(4);
    expect(state.table.every(card => card.rank !== 11)).toBe(true);
    expect(state.deck).toContainEqual(cards('clubs-11')[0]);
    expect(state.deck).toHaveLength(40);
  });

  it('offers both ways to make eleven, counts an ace as one, and rejects an illegal lay or capture', () => {
    const state = position('hearts-7', 'clubs-4', 'clubs-3', 'diamonds-14', 'clubs-10');
    const before = structuredClone(state);
    expect(legal(state)).toEqual([
      { cardId: 'hearts-7', take: ['clubs-4'] },
      { cardId: 'hearts-7', take: ['clubs-3', 'diamonds-14'] },
    ]);
    for (const take of [[], ['clubs-4', 'clubs-4'], ['clubs-3'], ['clubs-10']]) {
      expect(() => apply(state, { cardId: 'hearts-7', take })).toThrow();
    }
    expect(() => apply(state, { cardId: 'spades-9', take: [] })).toThrow();
    const next = apply(state, { cardId: 'hearts-7', take: ['diamonds-14', 'clubs-3'] });
    expect(next.captured[0]).toEqual(cards('hearts-7', 'clubs-3', 'diamonds-14'));
    expect(next.table).toEqual(cards('clubs-4', 'clubs-10'));
    expect(next.scores).toEqual([1, 0]);
    expect(state).toEqual(before);
  });

  it('matches kings and queens singly and leaves them behind when a jack sweeps', () => {
    const board = ['hearts-12', 'clubs-13', 'hearts-14', 'diamonds-11', 'spades-8'];
    expect(legal(position('spades-12', ...board))).toEqual([{ cardId: 'spades-12', take: ['hearts-12'] }]);
    expect(legal(position('hearts-13', ...board))).toEqual([{ cardId: 'hearts-13', take: ['clubs-13'] }]);
    const state = position('clubs-11', ...board);
    expect(legal(state)).toEqual([{ cardId: 'clubs-11', take: ['hearts-14', 'diamonds-11', 'spades-8'] }]);
    expect(apply(state, legal(state)[0]).table).toEqual(cards('hearts-12', 'clubs-13'));
  });

  it('awards a sur for an ordinary clear, except with a jack or on the last play', () => {
    const clear = position('hearts-8', 'clubs-3');
    const jack = position('hearts-11', 'clubs-3');
    expect(apply(clear, legal(clear)[0]).scores).toEqual([5, 0]);
    expect(apply(jack, legal(jack)[0]).scores).toEqual([1, 0]);
    const final: State = { ...clear, turn: 1, hands: [[], clear.hands[0]], deck: [] };
    expect(apply(final, legal(final)[0]).surs).toEqual([0, 0]);
  });

  it('awards uncaptured cards to the last capturer even if the other player plays last', () => {
    const final: State = { ...position('hearts-3', 'diamonds-10'), turn: 1, lastCapture: 0,
      hands: [[], cards('hearts-3')], deck: [] };
    const result = apply(final, legal(final)[0]);
    expect(result.captured[0]).toEqual(cards('diamonds-10', 'hearts-3'));
    expect(result.scores).toEqual([3, 0]);
  });

  it('scores special cards, surs and the seven-club threshold separately', () => {
    const six = cards('clubs-2', 'clubs-3', 'clubs-4', 'clubs-5', 'clubs-11', 'clubs-14', 'diamonds-10');
    expect(score(six, 0)).toBe(7);
    expect(score([...six, ...cards('clubs-8')], 2)).toBe(24);
  });

  it('finishes six packets of four cards with legal bot moves and accounts for all 52 cards', () => {
    let state = start(deck);
    for (let play = 0; play < 48; play++) {
      if (play % 8 === 0) expect(state.hands.map(hand => hand.length)).toEqual([4, 4]);
      const move = bot(state);
      expect(legal(state)).toContainEqual(move);
      state = apply(state, move);
    }
    expect(state.phase).toBe('done');
    expect(legal(state)).toEqual([]);
    expect(state.table).toEqual([]);
    expect(state.captured.flat().map(card => card.id).sort()).toEqual(deck.map(card => card.id).sort());
    expect(state.scores[0] + state.scores[1]).toBe(20 + 5 * (state.surs[0] + state.surs[1]));
    expect(() => apply(state, { cardId: 'hearts-2', take: [] })).toThrow();
  });
});
