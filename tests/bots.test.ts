import { describe, expect, it } from 'vitest';
import { chooseBotAction } from '../server/bots';
import type { BotView, Card } from '../shared/types';
const card = (suit: Card['suit'], rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` });
function view(hand: Card[], legalCardIds: string[] = []): BotView {
 return { selfSeat: 1, game: { phase: 'trump', hand, legalCardIds, hakem: 1, turn: 1, trump: null, playedCards: [], trick: [], lastTrick: null, tricks: [0,0], scores: [0,0], handNumber: 1, handWinner: null, handPoints: 0, winner: null } };
}
describe('Basic bot decisions', () => {
 it('chooses the longest suit from the five-card hand, breaking ties by rank then suit order', () => {
  expect(chooseBotAction(view([card('hearts',2),card('hearts',3),card('spades',14),card('clubs',14),card('diamonds',14)]))).toEqual({type:'trump',suit:'hearts'});
  expect(chooseBotAction(view([card('hearts',2),card('hearts',3),card('clubs',2),card('clubs',3),card('spades',14)]))).toEqual({type:'trump',suit:'clubs'});
 });
 it('wins with a legal following-suit card instead of discarding off suit', () => {
  const state=view([card('hearts',8),card('hearts',12),card('clubs',2)], ['hearts-8','hearts-12']);
  state.game.phase='playing'; state.game.trump='clubs';
  state.game.trick=[{seat:0,card:card('hearts',10)}];
  const before=structuredClone(state);
  expect(chooseBotAction(state)).toEqual({type:'play',cardId:'hearts-12'});
  expect(state).toEqual(before);
 });
 it('does nothing off turn or between hands', () => {
  const state=view([card('clubs',2)]);state.game.turn=0;
  expect(chooseBotAction(state)).toBeNull();
  state.game.turn=1;state.game.phase='handEnd';
  expect(chooseBotAction(state)).toBeNull();
 });
});
