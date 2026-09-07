// Frozen milestone-2 policy for strength comparisons; do not tune with the new strategy.
import type { Action } from '../shared/protocol';
import { SUITS, type BotView } from '../shared/types';
export type BotAction = Extract<Action, { type: 'trump' | 'play' }>;

/** Deliberately receives only this seat's hand and public game information. */
export function chooseBotAction({ selfSeat, game }: BotView): BotAction | null {
 if (game.turn !== selfSeat) return null;
 if (game.phase === 'trump' && game.hakem === selfSeat) {
  const suits = SUITS.map(suit => {
   const cards = game.hand.filter(card => card.suit === suit);
   return { suit, count: cards.length, strength: cards.reduce((sum, card) => sum + card.rank, 0) };
  });
  suits.sort((a,b) => b.count-a.count || b.strength-a.strength);
  return { type: 'trump', suit: suits[0].suit };
 }
 if (game.phase === 'playing') {
  const legal = game.hand.filter(card => game.legalCardIds.includes(card.id));
  legal.sort((a,b) => a.rank-b.rank || SUITS.indexOf(a.suit)-SUITS.indexOf(b.suit));
  return legal.length ? { type: 'play', cardId: legal[0].id } : null;
 }
 return null;
}
