import { describe, expect, it } from 'vitest';
import { createDeck, newGame, chooseTrump, legalCards, playCard, nextHand } from '../shared/rules';
import type { Card, GameState, Seat } from '../shared/types';
const card = (suit: Card['suit'], rank: number): Card => ({ id: suit + '-' + rank, suit, rank });
function playing(overrides: Partial<GameState> = {}): GameState {
 return { phase: 'playing', hands: [[], [], [], []], deck: [], hakem: 0, turn: 0, trump: 'spades', playedCards: [], trick: [], lastTrick: null, tricks: [0,0], scores: [0,0], handNumber: 1, handWinner: null, handPoints: 0, winner: null, ...overrides };
}
describe('Hokm rules', () => {
 it('creates exactly 52 distinct cards with four suits and ranks 2 through ace', () => {
  const deck = createDeck(); expect(deck).toHaveLength(52);
  expect(new Set(deck.map(c => c.id)).size).toBe(52);
  for (const suit of ['clubs','diamonds','hearts','spades']) expect(deck.filter(c => c.suit === suit).map(c => c.rank).sort((a,b)=>a-b)).toEqual([2,3,4,5,6,7,8,9,10,11,12,13,14]);
 });
 it('reveals only Hakem first five cards before trump, then deals 13 each without duplicates', () => {
  const deck = createDeck(); const initial = newGame(deck, 2);
  expect(initial.hands.map(h=>h.length)).toEqual([0,0,5,0]);
  expect(initial.hands[2]).toEqual(deck.slice(0,5)); expect(initial.deck).toHaveLength(47);
  const game = chooseTrump(initial,2,'hearts');
  expect(game.hands.map(h=>h.length)).toEqual([13,13,13,13]);
  expect(new Set(game.hands.flat().map(c=>c.id)).size).toBe(52);
  expect(game.deck).toEqual([]); expect(game.turn).toBe(2); expect(game.phase).toBe('playing');
  expect(initial.hands[2]).toHaveLength(5);
 });
 it('rejects trump selection by anyone except Hakem and reselection', () => {
  const game = newGame(createDeck(),0);
  expect(()=>chooseTrump(game,1,'hearts')).toThrow();
  expect(()=>chooseTrump(chooseTrump(game,0,'hearts'),0,'clubs')).toThrow();
 });
 it('requires following suit even when trump is available', () => {
  const state=playing({turn:1, trick:[{seat:0,card:card('hearts',10)}], hands:[[],[card('hearts',2),card('spades',14),card('clubs',8)],[],[]]});
  expect(legalCards(state,1).map(c=>c.id)).toEqual(['hearts-2']);
  expect(()=>playCard(state,1,'spades-14')).toThrow(/suit/i);
  expect(()=>playCard(state,0,'hearts-2')).toThrow(/turn/i);
  expect(()=>playCard(state,1,'hearts-14')).toThrow(/hand/i);
 });
 it('allows discarding or trumping when void in the led suit', () => {
  const state=playing({turn:1,trick:[{seat:0,card:card('hearts',10)}],hands:[[],[card('spades',2),card('clubs',14)],[],[]]});
  expect(legalCards(state,1).map(c=>c.id)).toEqual(['spades-2','clubs-14']);
  expect(playCard(state,1,'clubs-14').turn).toBe(2);
 });
 it('highest trump wins over an ace of the led suit; winner leads next', () => {
  let state=playing({hands:[[card('hearts',14)],[card('spades',2)],[card('spades',10)],[card('hearts',13)]]});
  for(const [seat,id] of [[0,'hearts-14'],[1,'spades-2'],[2,'spades-10'],[3,'hearts-13']] as [Seat,string][]) state=playCard(state,seat,id);
  expect(state.turn).toBe(2); expect(state.tricks).toEqual([1,0]); expect(state.trick).toEqual([]);
  expect(state.lastTrick?.winner).toBe(2); expect(state.lastTrick?.plays).toHaveLength(4);
 });
 it('highest led-suit card wins when no trump is played', () => {
  const state=playing({turn:3,trick:[{seat:0,card:card('hearts',10)},{seat:1,card:card('clubs',14)},{seat:2,card:card('hearts',13)}],hands:[[],[],[],[card('hearts',11)]]});
  expect(playCard(state,3,'hearts-11').turn).toBe(2);
 });
 it.each([{hakem:0 as Seat,winner:0 as Seat,points:2},{hakem:1 as Seat,winner:0 as Seat,points:3}])('scores a seven-zero sweep immediately: $points points', ({hakem,winner,points}) => {
  const state=playing({hakem,turn:3,tricks:[6,0],trick:[{seat:winner,card:card('hearts',14)},{seat:1,card:card('hearts',3)},{seat:2,card:card('hearts',4)}],hands:[[],[],[],[card('hearts',5)]]});
  const result=playCard(state,3,'hearts-5');
  expect(result.phase).toBe('handEnd'); expect(result.scores).toEqual([points,0]); expect(result.handPoints).toBe(points);
 });
 it('awards one point for a non-sweep and ends match at or above seven', () => {
  const state=playing({turn:3,tricks:[6,2],scores:[6,1],trick:[{seat:0,card:card('hearts',14)},{seat:1,card:card('hearts',3)},{seat:2,card:card('hearts',4)}],hands:[[],[],[],[card('hearts',5)]]});
  const result=playCard(state,3,'hearts-5');
  expect(result.phase).toBe('matchEnd'); expect(result.scores).toEqual([7,1]); expect(result.winner).toBe(0);
  expect(()=>playCard(result,0,'hearts-14')).toThrow();
  expect(()=>nextHand(result,createDeck())).toThrow();
 });
 it('retains winning Hakem and moves anticlockwise after Hakem loses', () => {
  expect(nextHand(playing({phase:'handEnd',hakem:2,handWinner:0,scores:[2,0]}),createDeck()).hakem).toBe(2);
  const next=nextHand(playing({phase:'handEnd',hakem:2,handWinner:1,scores:[2,1]}),createDeck());
  expect(next.hakem).toBe(3); expect(next.scores).toEqual([2,1]); expect(next.handNumber).toBe(2);
 });
 it('rejects malformed decks before dealing',()=>{expect(()=>newGame(createDeck().slice(1),0)).toThrow();});
});
