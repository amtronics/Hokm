import { describe, expect, it } from 'vitest';
import { chooseBotAction } from '../server/bots';
import { chooseTrump, createDeck, newGame, playCard, nextHand, legalCards } from '../shared/rules';
import type { BotView, Card, PlayedCard, Seat } from '../shared/types';
const c=(suit:Card['suit'],rank:number):Card=>({suit,rank,id:`${suit}-${rank}`});
const p=(seat:Seat,suit:Card['suit'],rank:number):PlayedCard=>({seat,card:c(suit,rank)});
function table(hand:Card[], trick:PlayedCard[]=[], seat:Seat=3, history:PlayedCard[]=[]):BotView {
 return {selfSeat:seat,game:{phase:'playing',hand,legalCardIds:hand.filter(card=>!trick.length||!hand.some(c=>c.suit===trick[0].card.suit)||card.suit===trick[0].card.suit).map(c=>c.id),
 hakem:0,turn:seat,trump:'spades',trick,lastTrick:null,tricks:[0,0],scores:[0,0],handNumber:1,handWinner:null,handPoints:0,winner:null,playedCards:history}};
}
const action=(view:BotView)=>chooseBotAction(view);
describe('Tactical bot choices',()=>{
 it('saves a vulnerable king in second seat unless this trick can decide the hand',()=>{
  const view=table([c('hearts',2),c('hearts',13)],[p(0,'hearts',4)],1);
  expect(action(view)).toEqual({type:'play',cardId:'hearts-2'});
  view.game.tricks=[6,3];
  expect(action(view)).toEqual({type:'play',cardId:'hearts-13'});
  view.game.tricks=[3,6];
  expect(action(view)).toEqual({type:'play',cardId:'hearts-13'});
 });
 it('ruffs an ace economically with no evidence the next opponent can overtrump',()=>{
  const view=table([c('clubs',3),c('spades',4),c('spades',13)],[p(0,'hearts',14)],1);
  expect(action(view)).toEqual({type:'play',cardId:'spades-4'});
 });
 it('wins in fourth seat with the cheapest winning card',()=>{
  expect(action(table([c('hearts',2),c('hearts',11),c('hearts',14)],[p(0,'hearts',10),p(1,'hearts',3),p(2,'hearts',8)]))).toEqual({type:'play',cardId:'hearts-11'});
 });
 it('does not overtake a partner who has secured the trick',()=>{
  expect(action(table([c('hearts',2),c('hearts',14)],[p(0,'hearts',10),p(1,'hearts',13),p(2,'hearts',8)]))).toEqual({type:'play',cardId:'hearts-2'});
 });
 it('uses the cheapest trump to capture an opponent in fourth seat',()=>{
  expect(action(table([c('clubs',2),c('spades',4),c('spades',12)],[p(0,'hearts',14),p(1,'hearts',3),p(2,'hearts',8)]))).toEqual({type:'play',cardId:'spades-4'});
 });
 it('discards a loser instead of trumping a partner winner',()=>{
  expect(action(table([c('clubs',2),c('spades',4)],[p(0,'hearts',10),p(1,'hearts',14),p(2,'hearts',8)]))).toEqual({type:'play',cardId:'clubs-2'});
 });
 it('plays high enough to protect the trick from an opponent still to act',()=>{
  expect(action(table([c('hearts',2),c('hearts',12),c('hearts',14)],[p(0,'hearts',10),p(1,'hearts',8)],2))).toEqual({type:'play',cardId:'hearts-14'});
 });
 it('preserves an ace when discarding on an unbeatable enemy trump',()=>{
  expect(action(table([c('clubs',14),c('diamonds',3)],[p(0,'hearts',10),p(1,'hearts',8),p(2,'spades',14)]))).toEqual({type:'play',cardId:'diamonds-3'});
 });
 it('leads an established winner after higher cards have been played',()=>{
  const history=[p(0,'hearts',14),p(1,'hearts',13),p(2,'hearts',12),p(3,'hearts',11)];
  expect(action(table([c('hearts',10),c('hearts',2),c('clubs',3)],[],0,history))).toEqual({type:'play',cardId:'hearts-10'});
 });
 it('avoids cashing a side ace into an opponent known to be void with trump remaining',()=>{
  const history=[p(0,'hearts',2),p(1,'spades',2),p(2,'hearts',3),p(3,'hearts',4)];
  expect(action(table([c('hearts',14),c('clubs',14),c('clubs',2)],[],0,history))).toEqual({type:'play',cardId:'clubs-14'});
 });
 it('draws trump with a strong holding when enemy trumps remain',()=>{
  expect(action(table([c('spades',14),c('spades',13),c('spades',4),c('clubs',14)],[],0))).toEqual({type:'play',cardId:'spades-14'});
 });
 it('prefers a powerful trump pair over three small cards',()=>{
  const view=table([c('hearts',2),c('hearts',3),c('hearts',4),c('spades',14),c('spades',13)],[],0);
  view.game.phase='trump';view.game.trump=null;
  expect(action(view)).toEqual({type:'trump',suit:'spades'});
 });
 it('does not mutate its observation or act off-turn',()=>{
  const view=table([c('hearts',14),c('clubs',2)],[],0);const before=structuredClone(view);
  expect(action(view)).toEqual(action(structuredClone(view)));expect(view).toEqual(before);
  view.game.turn=1;expect(action(view)).toBeNull();
 });
});
describe('Public play history',()=>{
 it('records accepted cards once, retains completed tricks and resets for the next hand',()=>{
  let game=chooseTrump(newGame(createDeck(),0),0,'clubs');
  expect(game.playedCards).toEqual([]);
  const card=legalCards(game,game.turn)[0];game=playCard(game,game.turn,card.id);
  expect(game.playedCards).toEqual([{seat:0,card}]);
  const snapshot=structuredClone(game);
  expect(()=>playCard(game,0,card.id)).toThrow();expect(game).toEqual(snapshot);
  while(game.phase==='playing') game=playCard(game,game.turn,legalCards(game,game.turn)[0].id);
  expect(game.playedCards.length).toBeGreaterThanOrEqual(28);
  expect(new Set(game.playedCards.map(p=>p.card.id)).size).toBe(game.playedCards.length);
  expect(nextHand(game,createDeck()).playedCards).toEqual([]);
 });
});
