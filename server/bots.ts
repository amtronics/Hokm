import type { Action } from '../shared/protocol';
import { winningPlay } from '../shared/rules';
import { SUITS, type BotView, type Card, type Seat, type Suit } from '../shared/types';
import { buildKnowledge } from './bot-knowledge';

export type BotAction = Extract<Action, { type: 'trump' | 'play' }>;
const order = (a: Card, b: Card) => a.rank - b.rank || SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit);

function selectTrump(hand: Card[]): Suit {
  const honors: Record<number, number> = { 14: 8, 13: 5, 12: 3, 11: 1.5, 10: 0.5 };
  const candidates = SUITS.map(suit => {
    const cards = hand.filter(c => c.suit === suit);
    const ranks = new Set(cards.map(c => c.rank));
    const score = 5 * cards.length + 1.5 * cards.length ** 2
      + cards.reduce((sum, c) => sum + (honors[c.rank] ?? 0) + c.rank * 0.01, 0)
      + (ranks.has(14) && ranks.has(13) ? 3 : 0);
    return { suit, score };
  });
  return candidates.sort((a, b) => b.score - a.score)[0].suit;
}

/** Deterministic partnership tactics using one private hand and public plays. */
export function chooseBotAction({ selfSeat, game }: BotView): BotAction | null {
  if (game.turn !== selfSeat) return null;
  if (game.phase === 'trump' && game.hakem === selfSeat) {
    return { type: 'trump', suit: selectTrump(game.hand) };
  }
  const trump = game.trump;
  if (game.phase !== 'playing' || !trump) return null;
  const legal = game.hand.filter(c => game.legalCardIds.includes(c.id)).sort(order);
  const play = (card: Card): BotAction => ({ type: 'play', cardId: card.id });
  if (!legal.length) return null;
  if (legal.length === 1) return play(legal[0]);

  const { unseen, voids, isMaster } = buildKnowledge(game);
  const partner = ((selfSeat + 2) % 4) as Seat;
  const opponents = [((selfSeat + 1) % 4) as Seat, ((selfSeat + 3) % 4) as Seat];
  const critical = game.tricks.includes(6);
  const held = (suit: Suit) => game.hand.filter(c => c.suit === suit);
  const trumps = held(trump);
  const unseenTrumps = unseen.filter(c => c.suit === trump);
  const missingHigher = (card: Card) =>
    unseen.filter(other => other.suit === card.suit && other.rank > card.rank).length;
  const couldTrump = (seat: Seat) => unseenTrumps.length > 0 && !voids[seat].has(trump);
  const couldRuff = (seat: Seat, suit: Suit) => suit !== trump && voids[seat].has(suit) && couldTrump(seat);

  if (!game.trick.length) {
    const enemyTrump = opponents.some(couldTrump);
    const strongTrump = trumps.length >= 4 || (game.hakem % 2 === selfSeat % 2 && trumps.length >= 3);
    const leadScore = (card: Card) => {
      const { suit, rank } = card;
      if (suit === trump) {
        if (isMaster(card)) return (critical || (enemyTrump && trumps.length >= 3) ? 110 : 55) + rank * 0.1;
        // Establish a long trump suit without sacrificing an honor to a missing ace.
        return (strongTrump && enemyTrump && !critical ? 60 : 5) - rank * 0.2;
      }
      const danger = opponents.some(seat => couldRuff(seat, suit));
      const remaining = unseen.filter(c => c.suit === suit);
      if (isMaster(card)) {
        // A fresh suit is less likely to be cut than a suit already played twice.
        if (!enemyTrump) return 90 + rank * 0.1;
        if (danger) return 10 + rank * 0.1;
        return 75 + remaining.length * 2 + rank * 0.1;
      }
      if (couldRuff(partner, suit) && !danger) return 70 - rank * 0.1;
      // Set up a future ruff, but avoid stripping the low guard from a king.
      const cards = held(suit);
      const singleton = cards.length === 1 && trumps.length > 0;
      const guarded = cards.length === 2 && cards.some(c => missingHigher(c) === 1);
      return 25 + (singleton ? 12 : cards.length) - (guarded ? 10 : 0)
        - (danger ? 20 : 0) - rank * 0.3;
    };
    const leads = legal.map(card => ({ card, score: leadScore(card) }));
    return play(leads.sort((a, b) => b.score - a.score)[0].card);
  }

  const winner = winningPlay(game.trick, trump)!;
  const led = game.trick[0].card.suit;
  const discardCost = (card: Card) => {
    const cards = held(card.suit);
    const singleton = cards.length === 1 && trumps.length > 0;
    return card.rank + (card.suit === trump ? 40 : 0) + (isMaster(card) ? 20 : 0) - (singleton ? 6 : 0);
  };
  const discard = () => [...legal].sort((a, b) => discardCost(a) - discardCost(b))[0];
  const wins = legal.filter(card => winningPlay([winner, { seat: selfSeat, card }], trump)?.seat === selfSeat);
  if (!wins.length) return play(discard());

  // In last seat the result is known. Spend only the cheapest winner we need.
  if (game.trick.length === 3) return play(winner.seat === partner ? discard() : wins[0]);

  // The next player is the only remaining opponent. Charge extra for a high
  // trump only if they have actually shown a void in the led suit.
  const next = opponents[0];
  const threat = (card: Card) => {
    if (card.suit === trump && led !== trump && !voids[next].has(led)) return 0;
    if (couldRuff(next, card.suit)) return unseenTrumps.length;
    return voids[next].has(card.suit) ? 0 : missingHigher(card);
  };
  // Legal winners all share a suit. Equal threats favor the lower card.
  const best = wins.sort((a, b) => threat(a) - threat(b))[0];
  if (winner.seat === partner) {
    // Cover only when doing so reduces the risk to partner's winner.
    return play(threat(winner.card) > threat(best) ? best : discard());
  }

  // Second hand low. Give partner the last word instead of exposing a
  // vulnerable honor to the next opponent, unless the hand is at stake.
  if (!critical && game.trick.length === 1 && winner.card.rank < 10 && best.suit === led
      && threat(best) > 0 && !voids[partner].has(led)) {
    return play(legal[0]);
  }
  return play(best);
}
